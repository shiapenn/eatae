-- ============================================================================
-- Restrict public.profiles UPDATE to client-editable columns only
-- ============================================================================
-- Revokes table-level UPDATE on public.profiles from PUBLIC/anon/authenticated
-- and grants column-level UPDATE only on the four user-editable columns
-- (display_name, avatar_url, dietary_preferences, cooking_methods), keeping
-- server-owned columns (email, subscription_end_notice_dismissed, waitlist_*,
-- created_at, updated_at, id, user_id) protected from direct PostgREST writes.
-- Also scopes the UPDATE RLS policy explicitly TO authenticated with an
-- explicit WITH CHECK (auth.uid() = user_id).
-- ============================================================================

REVOKE UPDATE ON TABLE public.profiles FROM PUBLIC, anon, authenticated;

GRANT UPDATE (display_name, avatar_url, dietary_preferences, cooking_methods)
  ON TABLE public.profiles
  TO authenticated;

DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;
CREATE POLICY "Users can update their own profile"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
