-- Stage 7 rollback snapshot taken immediately before the authorized wipe (CONFIRM WIPE, 2026-10-31).
-- Private schema: no Data API exposure, no grants to anon/authenticated. Drop only after owner acceptance.
CREATE SCHEMA IF NOT EXISTS stage7_backup;
REVOKE ALL ON SCHEMA stage7_backup FROM PUBLIC;
REVOKE ALL ON SCHEMA stage7_backup FROM anon, authenticated;
CREATE TABLE stage7_backup.saved_menus         AS SELECT * FROM public.saved_menus;
CREATE TABLE stage7_backup.menu_recipes        AS SELECT * FROM public.menu_recipes;
CREATE TABLE stage7_backup.menu_feedback       AS SELECT * FROM public.menu_feedback;
CREATE TABLE stage7_backup.menu_events         AS SELECT * FROM public.menu_events;
CREATE TABLE stage7_backup.feedback            AS SELECT * FROM public.feedback;
CREATE TABLE stage7_backup.generation_requests AS SELECT * FROM public.generation_requests;
CREATE TABLE stage7_backup.menu_purchases      AS SELECT * FROM public.menu_purchases;
CREATE TABLE stage7_backup.payment_contexts    AS SELECT * FROM public.payment_contexts;
CREATE TABLE stage7_backup.subscriptions       AS SELECT * FROM public.subscriptions;
CREATE TABLE stage7_backup.usage_counters      AS SELECT * FROM public.usage_counters;
COMMENT ON SCHEMA stage7_backup IS 'Stage 7 pre-wipe snapshot; private; drop after owner acceptance';