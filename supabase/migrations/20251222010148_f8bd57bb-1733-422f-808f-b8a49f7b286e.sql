-- Create a table to store email signups from Fake Door test
CREATE TABLE public.waitlist_signups (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  email TEXT NOT NULL,
  feature TEXT NOT NULL, -- 'recipe' or 'pdf'
  source_page TEXT, -- where they signed up from
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create unique constraint on email + feature to prevent duplicates
CREATE UNIQUE INDEX waitlist_signups_email_feature_idx ON public.waitlist_signups (email, feature);

-- Enable Row Level Security
ALTER TABLE public.waitlist_signups ENABLE ROW LEVEL SECURITY;

-- Allow anyone to insert (public waitlist signup)
CREATE POLICY "Anyone can sign up for waitlist" 
ON public.waitlist_signups 
FOR INSERT 
WITH CHECK (true);

-- Only allow authenticated users with admin role to view (future use)
-- For now, no select policy - this is intentional for privacy
