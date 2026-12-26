-- Wire auth.users triggers (handle_new_user + handle_new_user_tier)
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

DROP TRIGGER IF EXISTS on_auth_user_created_tier ON auth.users;
CREATE TRIGGER on_auth_user_created_tier
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user_tier();

-- Foreign key / hot-path indexes (CONCURRENTLY not allowed inside migration tx)
CREATE INDEX IF NOT EXISTS idx_saved_menus_user_id        ON public.saved_menus(user_id);
CREATE INDEX IF NOT EXISTS idx_saved_menus_status         ON public.saved_menus(status);
CREATE INDEX IF NOT EXISTS idx_usage_counters_user_id     ON public.usage_counters(user_id);
CREATE INDEX IF NOT EXISTS idx_payment_contexts_user_id   ON public.payment_contexts(user_id);
CREATE INDEX IF NOT EXISTS idx_payment_contexts_expires_at ON public.payment_contexts(expires_at);
CREATE INDEX IF NOT EXISTS idx_menu_feedback_menu_id      ON public.menu_feedback(menu_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_user_id      ON public.subscriptions(user_id);