CREATE TABLE public.menu_recipes (
 menu_id uuid NOT NULL REFERENCES public.saved_menus(id) ON DELETE CASCADE,
 dish_index integer NOT NULL CHECK (dish_index >= 0),
 recipe jsonb NOT NULL DEFAULT '{}'::jsonb,
 PRIMARY KEY(menu_id,dish_index)
);
GRANT ALL ON public.menu_recipes TO service_role;
REVOKE ALL ON public.menu_recipes FROM anon, authenticated;
ALTER TABLE public.menu_recipes ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.menu_recipes IS 'Server-only recipes; no client policies or grants. Access exclusively through the verified identity resolver.';
CREATE TABLE public.menu_purchases (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid,
 menu_id uuid REFERENCES public.saved_menus(id) ON DELETE SET NULL,
 provider text NOT NULL DEFAULT 'stripe',
 provider_session_id text NOT NULL UNIQUE,
 provider_payment_ref text,
 amount_cents integer NOT NULL DEFAULT 0 CHECK(amount_cents>=0),
 currency text NOT NULL DEFAULT 'USD',
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','paid','refunded','disputed','failed')),
 settings_version text,
 refund_id text,
 refund_reason text,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.menu_purchases TO authenticated;
GRANT ALL ON public.menu_purchases TO service_role;
ALTER TABLE public.menu_purchases ENABLE ROW LEVEL SECURITY;
CREATE POLICY purchase_owner_read ON public.menu_purchases FOR SELECT TO authenticated USING(user_id=auth.uid());
CREATE UNIQUE INDEX menu_purchases_one_paid_per_menu ON public.menu_purchases(menu_id) WHERE status='paid' AND menu_id IS NOT NULL;
ALTER TABLE public.saved_menus ADD COLUMN IF NOT EXISTS is_shared boolean NOT NULL DEFAULT false;
ALTER TABLE public.saved_menus ADD COLUMN IF NOT EXISTS source_menu_id uuid;
COMMENT ON COLUMN public.saved_menus.is_shared IS 'Explicit owner consent to public overview; never exposes recipes or input_data.';