-- Restrict cleanup_expired_payment_contexts() to service_role only
-- This prevents authenticated users from calling this admin function via RPC

REVOKE EXECUTE ON FUNCTION public.cleanup_expired_payment_contexts() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.cleanup_expired_payment_contexts() FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.cleanup_expired_payment_contexts() FROM anon;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_payment_contexts() TO service_role;