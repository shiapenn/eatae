-- ============================================================
-- Task 1.1: Migrate admin authorization to user_roles table
-- ============================================================

-- 1. user_roles table
CREATE TABLE IF NOT EXISTS public.user_roles (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role       text NOT NULL CHECK (role IN ('admin', 'moderator')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

-- Deny-all from clients; only service_role / SECURITY DEFINER functions touch it.
DROP POLICY IF EXISTS "Service role only" ON public.user_roles;
CREATE POLICY "Service role only"
  ON public.user_roles
  FOR ALL
  TO authenticated, anon
  USING (false)
  WITH CHECK (false);

-- 2. has_role() — SECURITY DEFINER avoids RLS recursion
CREATE OR REPLACE FUNCTION public.has_role(check_role text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role = check_role
  );
$$;

GRANT EXECUTE ON FUNCTION public.has_role(text) TO authenticated, anon;

-- 3. Replace existing admin RLS policies (drop email-string, use has_role)
DROP POLICY IF EXISTS "Admin can view all menus" ON public.saved_menus;
CREATE POLICY "Admin can view all menus"
  ON public.saved_menus
  FOR SELECT
  TO authenticated
  USING (public.has_role('admin'));

DROP POLICY IF EXISTS "Admin can view all feedback" ON public.feedback;
CREATE POLICY "Admin can view all feedback"
  ON public.feedback
  FOR SELECT
  TO authenticated
  USING (public.has_role('admin'));

DROP POLICY IF EXISTS "Admin can view all feedback" ON public.menu_feedback;
CREATE POLICY "Admin can view all feedback"
  ON public.menu_feedback
  FOR SELECT
  TO authenticated
  USING (public.has_role('admin'));

-- 4. Seed the existing admin so /admin keeps working immediately.
--    (Idempotent; no-op if email not present or role already assigned.)
INSERT INTO public.user_roles (user_id, role)
SELECT id, 'admin'
FROM auth.users
WHERE lower(email) = 'info@eatae.xyz'
ON CONFLICT (user_id, role) DO NOTHING;

-- To grant admin to additional users later:
-- INSERT INTO public.user_roles (user_id, role)
-- SELECT id, 'admin' FROM auth.users WHERE lower(email) = 'someone@example.com'
-- ON CONFLICT DO NOTHING;
