-- Create tier enum for type safety
CREATE TYPE public.subscription_tier AS ENUM ('free', 'home_chef', 'pro_host');
CREATE TYPE public.billing_cycle AS ENUM ('monthly', 'annual');
CREATE TYPE public.subscription_status AS ENUM ('active', 'past_due', 'canceled', 'trialing');

-- Usage counters table - tracks weekly usage per user
CREATE TABLE public.usage_counters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE,
  weekly_menus INTEGER NOT NULL DEFAULT 0,
  weekly_pdfs INTEGER NOT NULL DEFAULT 0,
  total_saved_menus INTEGER NOT NULL DEFAULT 0,
  week_start_date DATE NOT NULL DEFAULT (date_trunc('week', now() AT TIME ZONE 'UTC'))::date,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Subscriptions table - tracks user subscription status
CREATE TABLE public.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE,
  tier subscription_tier NOT NULL DEFAULT 'free',
  billing_cycle billing_cycle,
  status subscription_status NOT NULL DEFAULT 'active',
  stripe_subscription_id TEXT,
  stripe_customer_id TEXT,
  current_period_start TIMESTAMP WITH TIME ZONE,
  current_period_end TIMESTAMP WITH TIME ZONE,
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT false,
  canceled_at TIMESTAMP WITH TIME ZONE,
  pdf_exports_at_cancel INTEGER,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.usage_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

-- RLS Policies for usage_counters
CREATE POLICY "Users can view their own usage"
ON public.usage_counters
FOR SELECT
USING (auth.uid() = user_id);

CREATE POLICY "Users can update their own usage"
ON public.usage_counters
FOR UPDATE
USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own usage"
ON public.usage_counters
FOR INSERT
WITH CHECK (auth.uid() = user_id);

-- RLS Policies for subscriptions
CREATE POLICY "Users can view their own subscription"
ON public.subscriptions
FOR SELECT
USING (auth.uid() = user_id);

CREATE POLICY "Users can update their own subscription"
ON public.subscriptions
FOR UPDATE
USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own subscription"
ON public.subscriptions
FOR INSERT
WITH CHECK (auth.uid() = user_id);

-- Trigger to update updated_at
CREATE TRIGGER update_usage_counters_updated_at
BEFORE UPDATE ON public.usage_counters
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_subscriptions_updated_at
BEFORE UPDATE ON public.subscriptions
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Function to auto-create usage counters and subscription for new users
CREATE OR REPLACE FUNCTION public.handle_new_user_tier()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  -- Create usage counter
  INSERT INTO public.usage_counters (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;
  
  -- Create free subscription
  INSERT INTO public.subscriptions (user_id, tier, status)
  VALUES (NEW.id, 'free', 'active')
  ON CONFLICT (user_id) DO NOTHING;
  
  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE WARNING 'Failed to create tier data for user %: %', NEW.id, SQLERRM;
    RETURN NEW;
END;
$$;

-- Trigger for new user tier setup
CREATE TRIGGER on_auth_user_created_tier
AFTER INSERT ON auth.users
FOR EACH ROW
EXECUTE FUNCTION public.handle_new_user_tier();

-- Function to get user's effective tier limits
CREATE OR REPLACE FUNCTION public.get_tier_limits(p_tier subscription_tier)
RETURNS TABLE(
  weekly_menu_limit INTEGER,
  weekly_pdf_limit INTEGER,
  saved_menu_limit INTEGER,
  can_view_full_recipes BOOLEAN,
  pdf_watermarked BOOLEAN
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    CASE p_tier
      WHEN 'free' THEN 8
      WHEN 'home_chef' THEN -1  -- unlimited
      WHEN 'pro_host' THEN -1   -- unlimited
    END as weekly_menu_limit,
    CASE p_tier
      WHEN 'free' THEN 1
      WHEN 'home_chef' THEN 9
      WHEN 'pro_host' THEN 30
    END as weekly_pdf_limit,
    CASE p_tier
      WHEN 'free' THEN 3
      WHEN 'home_chef' THEN 50
      WHEN 'pro_host' THEN -1  -- unlimited
    END as saved_menu_limit,
    CASE p_tier
      WHEN 'free' THEN false
      WHEN 'home_chef' THEN true
      WHEN 'pro_host' THEN true
    END as can_view_full_recipes,
    CASE p_tier
      WHEN 'free' THEN true
      WHEN 'home_chef' THEN false
      WHEN 'pro_host' THEN false
    END as pdf_watermarked;
$$;