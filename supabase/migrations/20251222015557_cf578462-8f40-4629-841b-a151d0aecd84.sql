-- Add unique constraint on email + feature to prevent duplicate signups for the same feature
ALTER TABLE public.waitlist_signups 
ADD CONSTRAINT waitlist_signups_email_feature_unique UNIQUE (email, feature);