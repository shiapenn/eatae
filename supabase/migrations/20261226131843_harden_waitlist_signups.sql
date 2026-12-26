-- ============================================================================
-- Harden public.waitlist_signups (service-role only writes + length bounds)
-- ============================================================================
-- 1. Revokes direct PostgREST privileges (including INSERT) on
--    public.waitlist_signups from PUBLIC, anon, and authenticated.
--    Future waitlist UX must route through a rate-limited Edge Function or
--    server-side RPC using ON CONFLICT DO NOTHING.
-- 2. Drops the open client INSERT RLS policy and installs an explicit deny
--    INSERT policy matching the existing SELECT/UPDATE/DELETE deny policies.
-- 3. Adds text-length CHECK constraints on email, feature, and source_page.
-- ============================================================================

REVOKE ALL ON TABLE public.waitlist_signups FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "Anyone can sign up for waitlist with valid email" ON public.waitlist_signups;
DROP POLICY IF EXISTS "Deny insert on waitlist signups" ON public.waitlist_signups;
CREATE POLICY "Deny insert on waitlist signups"
  ON public.waitlist_signups
  FOR INSERT
  TO authenticated, anon
  WITH CHECK (false);

ALTER TABLE public.waitlist_signups
  DROP CONSTRAINT IF EXISTS waitlist_signups_email_length_check,
  DROP CONSTRAINT IF EXISTS waitlist_signups_feature_length_check,
  DROP CONSTRAINT IF EXISTS waitlist_signups_source_page_length_check,
  ADD CONSTRAINT waitlist_signups_email_length_check
    CHECK (char_length(btrim(email)) > 0 AND char_length(email) <= 254),
  ADD CONSTRAINT waitlist_signups_feature_length_check
    CHECK (char_length(btrim(feature)) > 0 AND char_length(feature) <= 100),
  ADD CONSTRAINT waitlist_signups_source_page_length_check
    CHECK (source_page IS NULL OR char_length(source_page) <= 500);
