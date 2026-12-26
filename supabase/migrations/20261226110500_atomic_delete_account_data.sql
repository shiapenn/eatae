-- ============================================================================
-- Atomic Account Deletion Data RPC (SEC-003)
-- ============================================================================
-- Performs the exact same blocking eligibility checks as
-- public.delete_payment_records_for(uuid) inside a single atomic transaction
-- BEFORE deleting saved_menus, pdf_export_log, subscription_starts,
-- usage_counters, payment_contexts, or profiles.
--
-- If the user has any live subscription entitlement (including admin-granted
-- or past_due with active entitlement) or any active/trialing subscription
-- row with NULL or future current_period_end (across all rows), the call
-- raises 'active_paid_subscription_blocks_deletion' (P0001) and zero rows
-- are deleted or modified.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.delete_account_data_for(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'user_id_required' USING ERRCODE = '22023';
  END IF;

  -- 1. Enforce exact blocking eligibility checks and anonymize/end payment
  --    records first. Raises 'active_paid_subscription_blocks_deletion'
  --    (P0001) before any destructive delete if active paid time is live.
  PERFORM public.delete_payment_records_for(p_user_id);

  -- 2. Delete user menus (cascades menu_recipes/menu_feedback; nulls
  --    payments.menu_id and entitlements.menu_id while retaining paid ledger
  --    rows and title snapshots). Runs before usage_counters deletion because
  --    sync_saved_menu_counter_trg upserts usage_counters on saved_menus DELETE.
  DELETE FROM public.saved_menus
   WHERE user_id = p_user_id;

  -- 3. Delete refund-eligibility personal records (pdf_export_log and
  --    subscription_starts).
  PERFORM public.delete_refund_records_for(p_user_id);

  -- 4. Delete usage counters, payment contexts, and profile in the same transaction.
  DELETE FROM public.usage_counters
   WHERE user_id = p_user_id;

  DELETE FROM public.payment_contexts
   WHERE user_id = p_user_id;

  DELETE FROM public.profiles
   WHERE user_id = p_user_id;
END;
$$;

COMMENT ON FUNCTION public.delete_account_data_for(p_user_id uuid) IS
  'Atomic service-only account deletion transaction: enforces delete_payment_records_for eligibility checks before deleting saved_menus, refund records, usage_counters, payment_contexts, and profiles.';

REVOKE ALL ON FUNCTION public.delete_account_data_for(p_user_id uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.delete_account_data_for(p_user_id uuid)
  TO service_role;
