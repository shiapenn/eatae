-- Add waitlist tracking fields to profiles
ALTER TABLE public.profiles 
ADD COLUMN IF NOT EXISTS waitlist_status TEXT DEFAULT NULL,
ADD COLUMN IF NOT EXISTS waitlist_intent TEXT[] DEFAULT NULL,
ADD COLUMN IF NOT EXISTS first_waitlist_submitted_at TIMESTAMP WITH TIME ZONE DEFAULT NULL;