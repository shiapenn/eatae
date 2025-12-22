-- Add source_menu_id column to track which menu triggered the signup
ALTER TABLE public.waitlist_signups 
ADD COLUMN source_menu_id uuid NULL;

-- Add index for faster lookups by email
CREATE INDEX idx_waitlist_signups_email ON public.waitlist_signups(email);