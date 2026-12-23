-- Add dietary_preferences JSONB column to profiles table
ALTER TABLE public.profiles
ADD COLUMN dietary_preferences JSONB DEFAULT '{
  "allergens": [],
  "restrictions": [],
  "accordionExpanded": false
}'::jsonb;