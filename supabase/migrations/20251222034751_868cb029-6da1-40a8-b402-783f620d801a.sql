-- Fix 1: Add restrictive SELECT policy to waitlist_signups to prevent email exposure
-- Only service_role (backend) can read waitlist emails
CREATE POLICY "No public select on waitlist" 
ON public.waitlist_signups 
FOR SELECT 
USING (false);

-- Fix 2: Improve handle_new_user function with error handling and conflict resolution
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (user_id, email, display_name)
  VALUES (
    NEW.id, 
    NEW.email,
    COALESCE(NULLIF(split_part(NEW.email, '@', 1), ''), 'User')
  )
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    -- Log error but don't fail auth
    RAISE WARNING 'Failed to create profile for user %: %', NEW.id, SQLERRM;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;