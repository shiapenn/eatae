-- ============================================================================
-- Harden public.feedback: service-only writes and text-length CHECK bounds
-- ============================================================================
-- 1. Revoke direct PostgREST INSERT/UPDATE/DELETE grants on public.feedback
--    from authenticated (retain SELECT for owner/admin read policies and ALL
--    for service_role so the submit-feedback Edge Function inserts after
--    rate-limit and payload validation).
-- 2. Drop the matching client-write RLS policies on public.feedback.
-- 3. Add text-length CHECK constraints (NOT VALID so any legacy production
--    rows do not block rollout while every new INSERT/UPDATE is enforced).
-- ============================================================================

REVOKE INSERT, UPDATE, DELETE ON TABLE public.feedback FROM authenticated;

DROP POLICY IF EXISTS "Users can submit their own feedback" ON public.feedback;
DROP POLICY IF EXISTS "Users can update their own feedback" ON public.feedback;
DROP POLICY IF EXISTS "Users can delete their own feedback" ON public.feedback;

ALTER TABLE public.feedback
  DROP CONSTRAINT IF EXISTS feedback_message_length_check,
  DROP CONSTRAINT IF EXISTS feedback_current_url_length_check,
  DROP CONSTRAINT IF EXISTS feedback_browser_info_length_check,
  DROP CONSTRAINT IF EXISTS feedback_device_info_length_check,
  DROP CONSTRAINT IF EXISTS feedback_user_email_length_check,
  DROP CONSTRAINT IF EXISTS feedback_location_city_length_check,
  DROP CONSTRAINT IF EXISTS feedback_location_country_length_check;

ALTER TABLE public.feedback
  ADD CONSTRAINT feedback_message_length_check
    CHECK (char_length(btrim(message)) >= 1 AND char_length(message) <= 2000) NOT VALID,
  ADD CONSTRAINT feedback_current_url_length_check
    CHECK (current_url IS NULL OR char_length(current_url) <= 500) NOT VALID,
  ADD CONSTRAINT feedback_browser_info_length_check
    CHECK (browser_info IS NULL OR char_length(browser_info) <= 200) NOT VALID,
  ADD CONSTRAINT feedback_device_info_length_check
    CHECK (device_info IS NULL OR char_length(device_info) <= 200) NOT VALID,
  ADD CONSTRAINT feedback_user_email_length_check
    CHECK (char_length(user_email) <= 320) NOT VALID,
  ADD CONSTRAINT feedback_location_city_length_check
    CHECK (location_city IS NULL OR char_length(location_city) <= 120) NOT VALID,
  ADD CONSTRAINT feedback_location_country_length_check
    CHECK (location_country IS NULL OR char_length(location_country) <= 120) NOT VALID;
