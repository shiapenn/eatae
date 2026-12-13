-- Reverse SQL for drizzle/migrations/0063_reversible_menu_sharing.sql
-- Drops the owner-only set_menu_unshared RPC without affecting existing saved_menus rows or set_menu_shared.

REVOKE ALL ON FUNCTION public.set_menu_unshared(uuid) FROM authenticated;
DROP FUNCTION IF EXISTS public.set_menu_unshared(uuid);
