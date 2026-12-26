-- ============================================================================
-- Harden public 'avatars' Storage bucket & storage.objects RLS policies
-- ============================================================================
-- 1. Enforce a 2 MiB file_size_limit and image-only allowed_mime_types on the
--    public 'avatars' bucket in storage.buckets.
-- 2. Recreate all four 'avatars' storage.objects policies scoped strictly
--    TO authenticated, restricting object name to '<auth.uid()>/avatar.webp'
--    (matching ProfileAvatarUpload.tsx), with explicit WITH CHECK on INSERT
--    and UPDATE that also rejects disallowed MIME types or oversized metadata
--    when metadata is populated.
-- ============================================================================

UPDATE storage.buckets
SET
  file_size_limit = 2097152,
  allowed_mime_types = ARRAY['image/webp', 'image/jpeg', 'image/png']::text[]
WHERE id = 'avatars';

DROP POLICY IF EXISTS "Users can list their own avatar folder" ON storage.objects;
CREATE POLICY "Users can list their own avatar folder"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'avatars'::text
    AND name = ((auth.uid())::text || '/avatar.webp')
  );

DROP POLICY IF EXISTS "Users can upload their own avatar" ON storage.objects;
CREATE POLICY "Users can upload their own avatar"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'::text
    AND name = ((auth.uid())::text || '/avatar.webp')
    AND (
      metadata IS NULL
      OR (
        (
          metadata->>'mimetype' IS NULL
          OR lower(metadata->>'mimetype') = ANY (ARRAY['image/webp', 'image/jpeg', 'image/png']::text[])
        )
        AND (
          metadata->>'size' IS NULL
          OR (
            (metadata->>'size') ~ '^[0-9]+$'
            AND (metadata->>'size')::numeric <= 2097152
          )
        )
        AND (
          metadata->>'contentLength' IS NULL
          OR (
            (metadata->>'contentLength') ~ '^[0-9]+$'
            AND (metadata->>'contentLength')::numeric <= 2097152
          )
        )
      )
    )
  );

DROP POLICY IF EXISTS "Users can update their own avatar" ON storage.objects;
CREATE POLICY "Users can update their own avatar"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'avatars'::text
    AND name = ((auth.uid())::text || '/avatar.webp')
  )
  WITH CHECK (
    bucket_id = 'avatars'::text
    AND name = ((auth.uid())::text || '/avatar.webp')
    AND (
      metadata IS NULL
      OR (
        (
          metadata->>'mimetype' IS NULL
          OR lower(metadata->>'mimetype') = ANY (ARRAY['image/webp', 'image/jpeg', 'image/png']::text[])
        )
        AND (
          metadata->>'size' IS NULL
          OR (
            (metadata->>'size') ~ '^[0-9]+$'
            AND (metadata->>'size')::numeric <= 2097152
          )
        )
        AND (
          metadata->>'contentLength' IS NULL
          OR (
            (metadata->>'contentLength') ~ '^[0-9]+$'
            AND (metadata->>'contentLength')::numeric <= 2097152
          )
        )
      )
    )
  );

DROP POLICY IF EXISTS "Users can delete their own avatar" ON storage.objects;
CREATE POLICY "Users can delete their own avatar"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'avatars'::text
    AND name = ((auth.uid())::text || '/avatar.webp')
  );
