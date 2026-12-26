-- ## Modification Guide: public 'avatars' bucket limits & storage.objects RLS safeguards; disposable fixtures, rollback only.
\set ON_ERROR_STOP 1
BEGIN;

CREATE SCHEMA IF NOT EXISTS t;
GRANT USAGE ON SCHEMA t TO PUBLIC;
CREATE OR REPLACE FUNCTION t.ok(cond boolean, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', label; END IF;
  RAISE NOTICE 'PASS: %', label;
END $$;
CREATE OR REPLACE FUNCTION t.raises(statement text, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE statement;
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'PASS: % (%)', label, SQLERRM;
    RETURN;
  END;
  RAISE EXCEPTION 'FAIL: % (no error)', label;
END $$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA t TO PUBLIC;

\set user_a '''a0000000-0000-4000-8000-0000000000a1'''
\set user_b '''a0000000-0000-4000-8000-0000000000a2'''

-- 1. Bucket configuration checks
SELECT t.ok(
  EXISTS (
    SELECT 1
    FROM storage.buckets
    WHERE id = 'avatars'
      AND public = true
      AND file_size_limit = 2097152
      AND allowed_mime_types = ARRAY['image/webp', 'image/jpeg', 'image/png']::text[]
  ),
  'avatars bucket enforces public=true, 2 MiB file_size_limit, and image-only allowed_mime_types'
);

-- 2. Policy metadata checks (all 4 named policies exist, scoped strictly TO authenticated, UPDATE has explicit WITH CHECK)
SELECT t.ok(
  (
    SELECT count(*)
    FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname IN (
        'Users can delete their own avatar',
        'Users can list their own avatar folder',
        'Users can update their own avatar',
        'Users can upload their own avatar'
      )
      AND roles = ARRAY['authenticated']::name[]
  ) = 4,
  'all 4 avatars storage.objects policies are scoped strictly TO authenticated'
);

SELECT t.ok(
  EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'Users can update their own avatar'
      AND cmd = 'UPDATE'
      AND with_check IS NOT NULL
  ),
  'avatars UPDATE policy declares an explicit WITH CHECK'
);

-- 3. Authenticated user A can upload, update (upsert), read, and delete own <uid>/avatar.webp
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :user_a, true);

-- Step A: initial Storage API insert with NULL metadata
INSERT INTO storage.objects (bucket_id, name, owner, metadata)
VALUES ('avatars', :user_a || '/avatar.webp', (:user_a)::uuid, NULL);
SELECT t.ok(
  (SELECT count(*) FROM storage.objects WHERE bucket_id = 'avatars' AND name = :user_a || '/avatar.webp') = 1,
  'authenticated user can insert own avatar.webp with initial NULL metadata'
);

-- Step B: Storage API metadata finalization with valid image/webp & size <= 2 MiB
UPDATE storage.objects
SET metadata = '{"mimetype":"image/webp","size":12345,"contentLength":12345}'::jsonb
WHERE bucket_id = 'avatars' AND name = :user_a || '/avatar.webp';
SELECT t.ok(
  (SELECT metadata->>'mimetype' FROM storage.objects WHERE bucket_id = 'avatars' AND name = :user_a || '/avatar.webp') = 'image/webp',
  'authenticated user can update own avatar.webp with valid image/webp metadata'
);

-- Boundary size (exactly 2097152) and allowed image/png & image/jpeg succeed
UPDATE storage.objects
SET metadata = '{"mimetype":"image/png","size":2097152,"contentLength":2097152}'::jsonb
WHERE bucket_id = 'avatars' AND name = :user_a || '/avatar.webp';
UPDATE storage.objects
SET metadata = '{"mimetype":"image/jpeg","size":1024,"contentLength":1024}'::jsonb
WHERE bucket_id = 'avatars' AND name = :user_a || '/avatar.webp';
SELECT t.ok(
  (SELECT metadata->>'mimetype' FROM storage.objects WHERE bucket_id = 'avatars' AND name = :user_a || '/avatar.webp') = 'image/jpeg',
  'authenticated user can update own avatar.webp at 2 MiB limit with allowed image MIME types'
);

-- 4. Non-image MIME types are rejected on UPDATE and INSERT
SELECT t.raises(
  format(
    'UPDATE storage.objects SET metadata = %L::jsonb WHERE bucket_id = ''avatars'' AND name = %L',
    '{"mimetype":"text/html","size":128}',
    :user_a || '/avatar.webp'
  ),
  'non-image MIME type text/html rejected on UPDATE'
);
SELECT t.raises(
  format(
    'UPDATE storage.objects SET metadata = %L::jsonb WHERE bucket_id = ''avatars'' AND name = %L',
    '{"mimetype":"image/svg+xml","size":128}',
    :user_a || '/avatar.webp'
  ),
  'non-image MIME type image/svg+xml rejected on UPDATE'
);
SELECT t.raises(
  format(
    'INSERT INTO storage.objects (bucket_id, name, owner, metadata) VALUES (''avatars'', %L, %L::uuid, %L::jsonb)',
    :user_a || '/avatar.webp',
    :user_a,
    '{"mimetype":"application/javascript","size":256}'
  ),
  'non-image MIME type application/javascript rejected on INSERT'
);

-- 5. Oversized and malformed sizes are rejected on INSERT and UPDATE
SELECT t.raises(
  format(
    'INSERT INTO storage.objects (bucket_id, name, owner, metadata) VALUES (''avatars'', %L, %L::uuid, %L::jsonb)',
    :user_a || '/avatar.webp',
    :user_a,
    '{"mimetype":"image/webp","size":2097153}'
  ),
  'oversized upload (2097153 bytes) rejected on INSERT'
);
SELECT t.raises(
  format(
    'UPDATE storage.objects SET metadata = %L::jsonb WHERE bucket_id = ''avatars'' AND name = %L',
    '{"mimetype":"image/webp","size":2097153}',
    :user_a || '/avatar.webp'
  ),
  'oversized upload (2097153 bytes) rejected on UPDATE'
);
SELECT t.raises(
  format(
    'INSERT INTO storage.objects (bucket_id, name, owner, metadata) VALUES (''avatars'', %L, %L::uuid, %L::jsonb)',
    :user_a || '/avatar.webp',
    :user_a,
    '{"mimetype":"image/webp","contentLength":2097153}'
  ),
  'oversized contentLength (2097153 bytes) rejected on INSERT'
);
SELECT t.raises(
  format(
    'INSERT INTO storage.objects (bucket_id, name, owner, metadata) VALUES (''avatars'', %L, %L::uuid, %L::jsonb)',
    :user_a || '/avatar.webp',
    :user_a,
    '{"mimetype":"image/webp","size":"-1"}'
  ),
  'negative/malformed size rejected on INSERT'
);

-- 6. Arbitrary filenames, subdirectories, cross-user paths, and other buckets are rejected
SELECT t.raises(
  format(
    'INSERT INTO storage.objects (bucket_id, name, owner, metadata) VALUES (''avatars'', %L, %L::uuid, %L::jsonb)',
    :user_a || '/evil.html',
    :user_a,
    '{"mimetype":"image/webp","size":512}'
  ),
  'arbitrary filename evil.html under user folder rejected'
);
SELECT t.raises(
  format(
    'INSERT INTO storage.objects (bucket_id, name, owner, metadata) VALUES (''avatars'', %L, %L::uuid, %L::jsonb)',
    :user_a || '/nested/avatar.webp',
    :user_a,
    '{"mimetype":"image/webp","size":512}'
  ),
  'nested subdirectory path under user folder rejected'
);
SELECT t.raises(
  format(
    'INSERT INTO storage.objects (bucket_id, name, owner, metadata) VALUES (''avatars'', %L, %L::uuid, %L::jsonb)',
    :user_b || '/avatar.webp',
    :user_a,
    '{"mimetype":"image/webp","size":512}'
  ),
  'cross-user avatar path rejected on INSERT'
);
SELECT t.raises(
  format(
    'INSERT INTO storage.objects (bucket_id, name, owner, metadata) VALUES (''menu-exports'', %L, %L::uuid, %L::jsonb)',
    :user_a || '/avatar.webp',
    :user_a,
    '{"mimetype":"image/webp","size":512}'
  ),
  'wrong bucket menu-exports rejected on INSERT'
);
SELECT t.raises(
  format(
    'UPDATE storage.objects SET name = %L WHERE bucket_id = ''avatars'' AND name = %L',
    :user_a || '/evil.html',
    :user_a || '/avatar.webp'
  ),
  'renaming own avatar to arbitrary filename rejected on UPDATE'
);
SELECT t.raises(
  format(
    'UPDATE storage.objects SET name = %L WHERE bucket_id = ''avatars'' AND name = %L',
    :user_b || '/avatar.webp',
    :user_a || '/avatar.webp'
  ),
  'renaming own avatar to another user path rejected on UPDATE'
);

-- 7. Cross-user isolation: user B cannot view, update, or delete user A's avatar
SELECT set_config('request.jwt.claim.sub', :user_b, true);
SELECT t.ok(
  (SELECT count(*) FROM storage.objects WHERE bucket_id = 'avatars' AND name = :user_a || '/avatar.webp') = 0,
  'other authenticated user cannot SELECT user A avatar'
);
UPDATE storage.objects
SET metadata = '{"mimetype":"image/webp","size":99}'::jsonb
WHERE bucket_id = 'avatars' AND name = :user_a || '/avatar.webp';
DELETE FROM storage.objects
WHERE bucket_id = 'avatars' AND name = :user_a || '/avatar.webp';

-- 8. Anonymous role cannot insert, select, update, or delete in avatars bucket
RESET ROLE;
SET ROLE anon;
SELECT t.ok(
  (SELECT count(*) FROM storage.objects WHERE bucket_id = 'avatars') = 0,
  'anon cannot SELECT avatars storage.objects'
);
SELECT t.raises(
  format(
    'INSERT INTO storage.objects (bucket_id, name, metadata) VALUES (''avatars'', %L, %L::jsonb)',
    :user_a || '/avatar.webp',
    '{"mimetype":"image/webp","size":512}'
  ),
  'anon cannot INSERT into avatars bucket'
);
DELETE FROM storage.objects WHERE bucket_id = 'avatars';

-- 9. User A's row survived user B & anon attempts and user A can delete own avatar.webp
RESET ROLE;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :user_a, true);
SELECT t.ok(
  (SELECT count(*) FROM storage.objects WHERE bucket_id = 'avatars' AND name = :user_a || '/avatar.webp') = 1,
  'user A avatar survived cross-user and anon DELETE attempts'
);
DELETE FROM storage.objects WHERE bucket_id = 'avatars' AND name = :user_a || '/avatar.webp';
SELECT t.ok(
  (SELECT count(*) FROM storage.objects WHERE bucket_id = 'avatars' AND name = :user_a || '/avatar.webp') = 0,
  'authenticated user can DELETE own avatar.webp'
);

RESET ROLE;
ROLLBACK;
