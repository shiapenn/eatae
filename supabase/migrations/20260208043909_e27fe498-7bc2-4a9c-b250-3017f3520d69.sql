-- Create menu_feedback table for storing user ratings on menus
CREATE TABLE public.menu_feedback (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  menu_id UUID NOT NULL REFERENCES public.saved_menus(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  rating TEXT NOT NULL CHECK (rating IN ('up', 'down')),
  reason TEXT,
  other_text TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(menu_id, user_id)
);

-- Enable RLS
ALTER TABLE public.menu_feedback ENABLE ROW LEVEL SECURITY;

-- Users can view their own feedback
CREATE POLICY "Users can view their own feedback"
ON public.menu_feedback
FOR SELECT
USING (auth.uid() = user_id);

-- Users can insert their own feedback
CREATE POLICY "Users can insert their own feedback"
ON public.menu_feedback
FOR INSERT
WITH CHECK (auth.uid() = user_id);

-- Users can update their own feedback
CREATE POLICY "Users can update their own feedback"
ON public.menu_feedback
FOR UPDATE
USING (auth.uid() = user_id);

-- Users can delete their own feedback
CREATE POLICY "Users can delete their own feedback"
ON public.menu_feedback
FOR DELETE
USING (auth.uid() = user_id);

-- Admin can view all feedback (for admin portal)
CREATE POLICY "Admin can view all feedback"
ON public.menu_feedback
FOR SELECT
USING (
  (SELECT email FROM auth.users WHERE id = auth.uid()) = 'info@whateat.xyz'
);

-- Create trigger for updated_at
CREATE TRIGGER update_menu_feedback_updated_at
BEFORE UPDATE ON public.menu_feedback
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Add index for faster lookups
CREATE INDEX idx_menu_feedback_menu_id ON public.menu_feedback(menu_id);
CREATE INDEX idx_menu_feedback_user_id ON public.menu_feedback(user_id);