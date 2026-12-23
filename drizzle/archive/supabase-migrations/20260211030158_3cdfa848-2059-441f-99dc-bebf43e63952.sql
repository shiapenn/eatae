
-- Add 'deleted' to the menu_status enum
ALTER TYPE public.menu_status ADD VALUE IF NOT EXISTS 'deleted';
