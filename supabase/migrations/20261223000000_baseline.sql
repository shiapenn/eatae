-- ============================================================================
-- Eatae Consolidated Database Baseline Migration (WP1)
-- ============================================================================
-- Source of truth: live schema derived/schema.sql (PostgreSQL 17 / Supabase).
-- Tooling decision (D4): Supabase CLI SQL migrations (supabase/migrations/).
-- Archived legacy migrations live under drizzle/archive/.
--
-- Documented intentional differences from derived/schema.sql:
--   1. R1: public.set_menu_unshared(uuid) verified present and owner-scoped.
--   2. R4: public.option_policy_current retains WITH (security_invoker='false',
--          security_barrier='true') intentionally so public/anon consumers read
--          only (version, policy, created_at) without exposing admin-only
--          option_policy_versions.catalog_snapshot; table grants tightened from
--          ALL to SELECT-only for anon and authenticated.
--   3. R5: public.feedback and public.payment_contexts user RLS policies scoped
--          explicitly TO authenticated (replacing implicit TO public); anon
--          privileges revoked; authenticated granted SELECT,INSERT,UPDATE,DELETE.
--   4. R9: Explicit GRANT USAGE ON SCHEMA public plus explicit REVOKE/GRANT on
--          every public table, view, sequence, column, and function so Data API
--          exposure never depends on platform default privileges.
--   5. Lovable / retired cleanup:
--        - Omitted Lovable-only internal role grants (sandbox_exec).
--        - Omitted retired test backup schemas (stage7_backup, stage7b_backup).
--        - Omitted Drizzle tracking schema (drizzle.__drizzle_migrations).
--        - Omitted one-off export bucket (database_export_14_12_26); declared
--          active storage buckets ('avatars' public, 'menu-exports' private).
--   6. Left to WP4: pg_cron schedules are NOT created here.
-- ============================================================================

SET check_function_bodies = false;

-- ----------------------------------------------------------------------------
-- 1. Extensions
-- ----------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_stat_statements WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS supabase_vault WITH SCHEMA vault;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;

-- ----------------------------------------------------------------------------
-- 2. Schema Usage Grants (R9)
-- ----------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO postgres, anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. Public Enum Types
-- ----------------------------------------------------------------------------
CREATE TYPE public.billing_cycle AS ENUM (
    'monthly',
    'annual'
);

CREATE TYPE public.menu_status AS ENUM (
    'draft',
    'saved',
    'deleted'
);

CREATE TYPE public.subscription_status AS ENUM (
    'active',
    'past_due',
    'canceled',
    'trialing'
);

CREATE TYPE public.subscription_tier AS ENUM (
    'free',
    'home_chef',
    'pro_host'
);

-- ----------------------------------------------------------------------------
-- 4. Public Tables & Identity Sequences (32 tables)
-- ----------------------------------------------------------------------------
CREATE TABLE public.app_settings (
    key text NOT NULL,
    group_name text NOT NULL,
    value_type text NOT NULL,
    value jsonb NOT NULL,
    constraints jsonb DEFAULT '{}'::jsonb NOT NULL,
    description jsonb DEFAULT '{}'::jsonb NOT NULL,
    affects text[] DEFAULT '{}'::text[] NOT NULL,
    is_public boolean DEFAULT false NOT NULL,
    audit_only boolean DEFAULT false NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    updated_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT app_settings_value_type_check CHECK ((value_type = ANY (ARRAY['bool'::text, 'int'::text, 'money_cents'::text, 'text_i18n'::text, 'enum'::text, 'enum_set'::text, 'ref'::text]))),
    CONSTRAINT app_settings_version_check CHECK ((version > 0))
);

CREATE TABLE public.app_settings_history (
    id bigint NOT NULL,
    key text NOT NULL,
    old_value jsonb NOT NULL,
    new_value jsonb NOT NULL,
    version integer NOT NULL,
    changed_by uuid,
    changed_at timestamp with time zone DEFAULT now() NOT NULL,
    reason text NOT NULL,
    rolled_back_from bigint
);

CREATE TABLE public.billing_subscriptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    provider text NOT NULL,
    livemode boolean DEFAULT false NOT NULL,
    provider_subscription_id text NOT NULL,
    provider_customer_id text,
    provider_price_id text,
    tier text NOT NULL,
    billing_cycle text NOT NULL,
    status text NOT NULL,
    current_period_start timestamp with time zone,
    current_period_end timestamp with time zone,
    cancel_at_period_end boolean DEFAULT false NOT NULL,
    cancel_at timestamp with time zone,
    canceled_at timestamp with time zone,
    first_paid_at timestamp with time zone,
    first_cycle_end timestamp with time zone,
    end_notice_dismissed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT billing_subscriptions_cycle_check CHECK ((billing_cycle = ANY (ARRAY['monthly'::text, 'annual'::text]))),
    CONSTRAINT billing_subscriptions_provider_sub_id_check CHECK ((length(TRIM(BOTH FROM provider_subscription_id)) > 0)),
    CONSTRAINT billing_subscriptions_status_check CHECK ((status = ANY (ARRAY['active'::text, 'trialing'::text, 'past_due'::text, 'paused'::text, 'canceled'::text, 'expired'::text, 'ended'::text]))),
    CONSTRAINT billing_subscriptions_tier_check CHECK ((tier = ANY (ARRAY['home_chef'::text, 'pro_host'::text])))
);

CREATE TABLE public.catalog_prices (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    product_key text NOT NULL,
    cycle text NOT NULL,
    provider text NOT NULL,
    livemode boolean DEFAULT false NOT NULL,
    currency text DEFAULT 'USD'::text NOT NULL,
    amount_cents integer NOT NULL,
    provider_price_id text NOT NULL,
    provider_product_id text,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT catalog_prices_amount_cents_check CHECK ((amount_cents > 0)),
    CONSTRAINT catalog_prices_currency_check CHECK ((currency ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT catalog_prices_cycle_check CHECK ((((product_key = 'menu_pass'::text) AND (cycle = 'one_time'::text)) OR ((product_key = ANY (ARRAY['subscription.home_chef'::text, 'subscription.pro_host'::text])) AND (cycle = ANY (ARRAY['monthly'::text, 'annual'::text]))))),
    CONSTRAINT catalog_prices_product_key_check CHECK ((product_key = ANY (ARRAY['menu_pass'::text, 'subscription.home_chef'::text, 'subscription.pro_host'::text]))),
    CONSTRAINT catalog_prices_provider_price_id_check CHECK ((length(TRIM(BOTH FROM provider_price_id)) > 0))
);

CREATE TABLE public.entitlements (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    type text NOT NULL,
    menu_id uuid,
    tier text,
    status text DEFAULT 'active'::text NOT NULL,
    starts_at timestamp with time zone DEFAULT now() NOT NULL,
    ends_at timestamp with time zone,
    revoked_at timestamp with time zone,
    revoked_reason text,
    admin_actor uuid,
    admin_reason text,
    source text NOT NULL,
    payment_id uuid,
    subscription_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT entitlements_source_check CHECK ((source = ANY (ARRAY['payment'::text, 'subscription'::text, 'admin'::text]))),
    CONSTRAINT entitlements_status_check CHECK ((status = ANY (ARRAY['active'::text, 'ended'::text, 'revoked'::text]))),
    CONSTRAINT entitlements_tier_check CHECK ((((type = 'menu_pass'::text) AND (tier IS NULL)) OR ((type = 'subscription'::text) AND (tier = ANY (ARRAY['home_chef'::text, 'pro_host'::text]))))),
    CONSTRAINT entitlements_type_check CHECK ((type = ANY (ARRAY['menu_pass'::text, 'subscription'::text])))
);

CREATE TABLE public.export_cleanup_codes (
    code_hash bytea NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT export_cleanup_codes_code_hash_check CHECK ((octet_length(code_hash) = 32))
);

CREATE TABLE public.feedback (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    user_email text NOT NULL,
    category text NOT NULL,
    message text NOT NULL,
    current_url text,
    browser_info text,
    device_info text,
    location_city text,
    location_country text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT feedback_category_check CHECK ((category = ANY (ARRAY['bug'::text, 'suggestion'::text, 'other'::text])))
);

CREATE TABLE public.generation_requests (
    user_id uuid NOT NULL,
    request_id uuid NOT NULL,
    input_hash text NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    menu_id uuid,
    quota_counted boolean DEFAULT false NOT NULL,
    error_code text,
    response_status integer,
    quota_result jsonb,
    provenance jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    quota_charged_at timestamp with time zone,
    CONSTRAINT generation_requests_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'succeeded'::text, 'failed'::text, 'rejected'::text])))
);

CREATE TABLE public.menu_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    occurred_at timestamp with time zone DEFAULT now() NOT NULL,
    user_id uuid,
    anon_session_id text,
    menu_id uuid,
    event_type text NOT NULL,
    props jsonb DEFAULT '{}'::jsonb NOT NULL,
    app_version text NOT NULL,
    source text NOT NULL,
    CONSTRAINT menu_events_source_check CHECK ((source = ANY (ARRAY['client'::text, 'server'::text])))
);

CREATE TABLE public.menu_feedback (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    menu_id uuid NOT NULL,
    user_id uuid NOT NULL,
    rating text NOT NULL,
    reason text,
    other_text text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT menu_feedback_rating_check CHECK ((rating = ANY (ARRAY['up'::text, 'down'::text])))
);

CREATE TABLE public.menu_purchases (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    menu_id uuid,
    provider text DEFAULT 'stripe'::text NOT NULL,
    provider_session_id text NOT NULL,
    provider_payment_ref text,
    amount_cents integer DEFAULT 0 NOT NULL,
    currency text DEFAULT 'USD'::text NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    settings_version text,
    refund_id text,
    refund_reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    menu_title_snapshot text,
    purchased_at timestamp with time zone,
    had_active_subscription_at_purchase boolean,
    refunded_amount_cents integer,
    refunded_at timestamp with time zone,
    CONSTRAINT menu_purchases_amount_cents_check CHECK ((amount_cents >= 0)),
    CONSTRAINT menu_purchases_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'paid'::text, 'refunded'::text, 'disputed'::text, 'failed'::text])))
);

CREATE TABLE public.menu_recipes (
    menu_id uuid NOT NULL,
    dish_index integer NOT NULL,
    recipe jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT menu_recipes_dish_index_check CHECK ((dish_index >= 0))
);

CREATE TABLE public.option_catalog (
    option_id text NOT NULL,
    kind text NOT NULL,
    tier_required text NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    notes text DEFAULT ''::text NOT NULL,
    updated_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT option_catalog_kind_check CHECK ((kind = ANY (ARRAY['method'::text, 'preference'::text]))),
    CONSTRAINT option_catalog_status_check CHECK ((status = ANY (ARRAY['active'::text, 'hidden'::text, 'retired'::text]))),
    CONSTRAINT option_catalog_tier_required_check CHECK ((tier_required = ANY (ARRAY['free'::text, 'subscription'::text])))
);

CREATE TABLE public.option_policy_versions (
    version bigint NOT NULL,
    policy jsonb NOT NULL,
    catalog_snapshot jsonb NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    reason text DEFAULT 'seed'::text NOT NULL,
    rolled_back_from bigint
);

CREATE TABLE public.payment_contexts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    menu_id uuid,
    intended_action text NOT NULL,
    tier_selection text,
    billing_cycle text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone DEFAULT (now() + '01:00:00'::interval) NOT NULL,
    used_at timestamp with time zone,
    CONSTRAINT payment_contexts_billing_cycle_check CHECK ((billing_cycle = ANY (ARRAY['monthly'::text, 'annual'::text]))),
    CONSTRAINT payment_contexts_intended_action_check CHECK ((intended_action = ANY (ARRAY['view_recipe'::text, 'save_menu'::text, 'export_pdf'::text, 'upgrade'::text]))),
    CONSTRAINT payment_contexts_tier_selection_check CHECK ((tier_selection = ANY (ARRAY['home_chef'::text, 'pro_host'::text])))
);

CREATE TABLE public.payment_customers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    provider text NOT NULL,
    livemode boolean DEFAULT false NOT NULL,
    provider_customer_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT payment_customers_provider_customer_id_check CHECK ((length(TRIM(BOTH FROM provider_customer_id)) > 0))
);

CREATE TABLE public.payment_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    provider text NOT NULL,
    provider_event_id text NOT NULL,
    livemode boolean NOT NULL,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    raw jsonb,
    raw_purge_after timestamp with time zone DEFAULT (now() + '90 days'::interval) NOT NULL,
    normalized jsonb DEFAULT '{}'::jsonb NOT NULL,
    status text DEFAULT 'received'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    last_error text,
    followups jsonb DEFAULT '[]'::jsonb NOT NULL,
    processed_at timestamp with time zone,
    correlation_id text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT payment_events_attempts_check CHECK ((attempts >= 0)),
    CONSTRAINT payment_events_followups_array_check CHECK ((jsonb_typeof(followups) = 'array'::text)),
    CONSTRAINT payment_events_provider_event_id_check CHECK ((length(TRIM(BOTH FROM provider_event_id)) > 0)),
    CONSTRAINT payment_events_status_check CHECK ((status = ANY (ARRAY['received'::text, 'processed'::text, 'ignored'::text, 'failed'::text, 'dead'::text])))
);

CREATE TABLE public.payment_providers (
    provider text NOT NULL,
    display_name text NOT NULL,
    mode text DEFAULT 'sandbox'::text NOT NULL,
    enabled boolean DEFAULT false NOT NULL,
    retired boolean DEFAULT false NOT NULL,
    capabilities text[] DEFAULT ARRAY[]::text[] NOT NULL,
    public_config jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT payment_providers_capabilities_check CHECK ((capabilities <@ ARRAY['checkout'::text, 'webhook'::text, 'subscription'::text, 'refund'::text, 'reconcile'::text])),
    CONSTRAINT payment_providers_id_check CHECK ((length(TRIM(BOTH FROM provider)) > 0)),
    CONSTRAINT payment_providers_mode_check CHECK ((mode = ANY (ARRAY['sandbox'::text, 'live'::text]))),
    CONSTRAINT payment_providers_public_config_object_check CHECK ((jsonb_typeof(public_config) = 'object'::text)),
    CONSTRAINT payment_providers_retired_disabled_check CHECK (((NOT retired) OR (NOT enabled)))
);

CREATE TABLE public.payment_refunds (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    payment_id uuid NOT NULL,
    provider text NOT NULL,
    livemode boolean DEFAULT false NOT NULL,
    refund_id text NOT NULL,
    amount_cents integer NOT NULL,
    currency text DEFAULT 'USD'::text NOT NULL,
    reason text,
    occurred_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT payment_refunds_amount_cents_check CHECK ((amount_cents > 0)),
    CONSTRAINT payment_refunds_currency_check CHECK ((currency ~ '^[A-Z]{3}$'::text))
);

CREATE TABLE public.payment_routes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    priority integer NOT NULL,
    kind text DEFAULT 'any'::text NOT NULL,
    region text DEFAULT 'any'::text NOT NULL,
    currency text DEFAULT 'USD'::text NOT NULL,
    provider text NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT payment_routes_currency_check CHECK ((currency ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT payment_routes_kind_check CHECK ((kind = ANY (ARRAY['menu_pass'::text, 'subscription'::text, 'any'::text]))),
    CONSTRAINT payment_routes_region_check CHECK ((length(TRIM(BOTH FROM region)) > 0))
);

CREATE TABLE public.payments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    provider text NOT NULL,
    livemode boolean DEFAULT false NOT NULL,
    kind text NOT NULL,
    provider_session_id text,
    provider_payment_ref text,
    provider_subscription_id text,
    menu_id uuid,
    menu_title_snapshot text,
    status text DEFAULT 'pending'::text NOT NULL,
    amount_cents integer NOT NULL,
    currency text DEFAULT 'USD'::text NOT NULL,
    tax_cents integer DEFAULT 0 NOT NULL,
    refunded_amount_cents integer DEFAULT 0 NOT NULL,
    refund_id text,
    refund_reason text,
    receipt_url text,
    had_active_subscription_at_purchase boolean,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    paid_at timestamp with time zone,
    refunded_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT payments_amounts_nonnegative_check CHECK (((amount_cents >= 0) AND (tax_cents >= 0) AND (refunded_amount_cents >= 0) AND (refunded_amount_cents <= amount_cents))),
    CONSTRAINT payments_currency_check CHECK ((currency ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT payments_kind_check CHECK ((kind = ANY (ARRAY['menu_pass'::text, 'subscription'::text]))),
    CONSTRAINT payments_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'paid'::text, 'partially_refunded'::text, 'refunded'::text, 'disputed'::text, 'canceled'::text, 'failed'::text, 'expired'::text])))
);

CREATE TABLE public.pdf_export_log (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    menu_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    menu_pass_at_export boolean NOT NULL,
    subscription_id text,
    export_key text NOT NULL,
    CONSTRAINT pdf_export_log_export_key_length CHECK (((char_length(export_key) >= 8) AND (char_length(export_key) <= 200)))
);

CREATE TABLE public.profiles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    display_name text,
    email text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    waitlist_status text,
    waitlist_intent text[],
    first_waitlist_submitted_at timestamp with time zone,
    dietary_preferences jsonb DEFAULT '{"allergens": [], "restrictions": [], "accordionExpanded": false}'::jsonb,
    avatar_url text,
    cooking_methods jsonb DEFAULT '{}'::jsonb NOT NULL,
    subscription_end_notice_dismissed text
);

CREATE TABLE public.rate_limit_windows (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    key text NOT NULL,
    window_start timestamp with time zone NOT NULL,
    count integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.saved_menus (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    menu_name text NOT NULL,
    carte_blanche_phrase text NOT NULL,
    carte_blanche_symbol text,
    dining_date date NOT NULL,
    diners integer NOT NULL,
    location text NOT NULL,
    budget numeric NOT NULL,
    currency text NOT NULL,
    menu_data jsonb NOT NULL,
    input_data jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    status public.menu_status DEFAULT 'saved'::public.menu_status NOT NULL,
    generation_meta jsonb DEFAULT '{}'::jsonb NOT NULL,
    is_shared boolean DEFAULT false NOT NULL,
    source_menu_id uuid,
    generation_request_id uuid,
    deleted_at timestamp with time zone,
    purge_at timestamp with time zone,
    CONSTRAINT saved_menu_retired_draft CHECK ((status = ANY (ARRAY['saved'::public.menu_status, 'deleted'::public.menu_status]))),
    CONSTRAINT saved_menus_lifecycle_timestamps CHECK (((status = 'deleted'::public.menu_status) OR ((deleted_at IS NULL) AND (purge_at IS NULL))))
);

CREATE TABLE public.subscription_refunds (
    charge_id text NOT NULL,
    user_id uuid NOT NULL,
    stripe_subscription_id text NOT NULL,
    stripe_customer_id text,
    invoice_id text,
    refund_id text,
    tier text,
    billing_cycle text,
    amount_paid_cents integer DEFAULT 0 NOT NULL,
    amount_refunded_cents integer DEFAULT 0 NOT NULL,
    currency text DEFAULT 'USD'::text NOT NULL,
    paid_at timestamp with time zone,
    refunded_at timestamp with time zone DEFAULT now() NOT NULL,
    receipt_url text,
    stripe_cancel_status text DEFAULT 'pending'::text NOT NULL,
    stripe_cancel_error text,
    stripe_canceled_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT subscription_refunds_amounts_check CHECK (((amount_paid_cents >= 0) AND (amount_refunded_cents >= 0))),
    CONSTRAINT subscription_refunds_cancel_status_check CHECK ((stripe_cancel_status = ANY (ARRAY['pending'::text, 'canceled'::text, 'failed'::text])))
);

CREATE TABLE public.subscription_scheduled_changes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    provider text NOT NULL,
    livemode boolean NOT NULL,
    provider_subscription_id text NOT NULL,
    from_price_id text NOT NULL,
    to_price_id text NOT NULL,
    to_tier text NOT NULL,
    to_cycle text NOT NULL,
    effective_at timestamp with time zone NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    applied_at timestamp with time zone,
    last_error text,
    claimed_at timestamp with time zone,
    claim_token uuid,
    claim_owner text,
    claim_expires_at timestamp with time zone,
    claim_previous_status text,
    claim_sentinel boolean DEFAULT false NOT NULL,
    CONSTRAINT subscription_scheduled_changes_claim_owner_check CHECK (((claim_owner IS NULL) OR (claim_owner = ANY (ARRAY['executor'::text, 'user_action'::text])))),
    CONSTRAINT subscription_scheduled_changes_claim_previous_status_check CHECK (((claim_previous_status IS NULL) OR (claim_previous_status = ANY (ARRAY['pending'::text, 'failed'::text])))),
    CONSTRAINT subscription_scheduled_changes_provider_check CHECK ((provider = ANY (ARRAY['stripe'::text, 'paddle'::text]))),
    CONSTRAINT subscription_scheduled_changes_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'processing'::text, 'applied'::text, 'canceled'::text, 'failed'::text]))),
    CONSTRAINT subscription_scheduled_changes_to_cycle_check CHECK ((to_cycle = ANY (ARRAY['monthly'::text, 'annual'::text]))),
    CONSTRAINT subscription_scheduled_changes_to_tier_check CHECK ((to_tier = ANY (ARRAY['home_chef'::text, 'pro_host'::text])))
);

ALTER TABLE ONLY public.subscription_scheduled_changes FORCE ROW LEVEL SECURITY;

CREATE TABLE public.subscription_starts (
    stripe_subscription_id text NOT NULL,
    user_id uuid NOT NULL,
    first_paid_at timestamp with time zone NOT NULL,
    first_cycle_end timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT subscription_starts_cycle_order CHECK ((first_cycle_end >= first_paid_at))
);

CREATE TABLE public.subscriptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    tier public.subscription_tier DEFAULT 'free'::public.subscription_tier NOT NULL,
    billing_cycle public.billing_cycle,
    status public.subscription_status DEFAULT 'active'::public.subscription_status NOT NULL,
    stripe_subscription_id text,
    stripe_customer_id text,
    current_period_start timestamp with time zone,
    current_period_end timestamp with time zone,
    cancel_at_period_end boolean DEFAULT false NOT NULL,
    canceled_at timestamp with time zone,
    pdf_exports_at_cancel integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    grace_period_end timestamp with time zone,
    last_payment_error text,
    payment_retry_count integer DEFAULT 0,
    cancel_at timestamp with time zone
);

CREATE TABLE public.usage_counters (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    weekly_menus integer DEFAULT 0 NOT NULL,
    weekly_pdfs integer DEFAULT 0 NOT NULL,
    total_saved_menus integer DEFAULT 0 NOT NULL,
    week_start_date date DEFAULT (date_trunc('week'::text, (now() AT TIME ZONE 'UTC'::text)))::date NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT usage_counters_total_saved_non_negative CHECK ((total_saved_menus >= 0)),
    CONSTRAINT usage_counters_weekly_menus_non_negative CHECK ((weekly_menus >= 0)),
    CONSTRAINT usage_counters_weekly_pdfs_non_negative CHECK ((weekly_pdfs >= 0))
);

CREATE TABLE public.user_roles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    role text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT user_roles_role_check CHECK ((role = ANY (ARRAY['admin'::text, 'moderator'::text])))
);

CREATE TABLE public.waitlist_signups (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email text NOT NULL,
    feature text NOT NULL,
    source_page text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    source_menu_id uuid
);

ALTER TABLE public.app_settings_history ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.app_settings_history_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

ALTER TABLE public.option_policy_versions ALTER COLUMN version ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.option_policy_versions_version_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

-- ----------------------------------------------------------------------------
-- 5. Primary Keys, Unique Constraints, Foreign Keys, and Indexes
-- ----------------------------------------------------------------------------
ALTER TABLE ONLY public.app_settings_history
    ADD CONSTRAINT app_settings_history_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.app_settings
    ADD CONSTRAINT app_settings_pkey PRIMARY KEY (key);

ALTER TABLE ONLY public.billing_subscriptions
    ADD CONSTRAINT billing_subscriptions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.billing_subscriptions
    ADD CONSTRAINT billing_subscriptions_provider_sub_unique UNIQUE (provider, livemode, provider_subscription_id);

ALTER TABLE ONLY public.catalog_prices
    ADD CONSTRAINT catalog_prices_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.catalog_prices
    ADD CONSTRAINT catalog_prices_provider_price_unique UNIQUE (provider, livemode, provider_price_id);

ALTER TABLE ONLY public.entitlements
    ADD CONSTRAINT entitlements_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.export_cleanup_codes
    ADD CONSTRAINT export_cleanup_codes_pkey PRIMARY KEY (code_hash);

ALTER TABLE ONLY public.feedback
    ADD CONSTRAINT feedback_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.generation_requests
    ADD CONSTRAINT generation_requests_pkey PRIMARY KEY (user_id, request_id);

ALTER TABLE ONLY public.menu_events
    ADD CONSTRAINT menu_events_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.menu_feedback
    ADD CONSTRAINT menu_feedback_menu_id_user_id_key UNIQUE (menu_id, user_id);

ALTER TABLE ONLY public.menu_feedback
    ADD CONSTRAINT menu_feedback_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.menu_purchases
    ADD CONSTRAINT menu_purchases_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.menu_purchases
    ADD CONSTRAINT menu_purchases_provider_session_id_key UNIQUE (provider_session_id);

ALTER TABLE ONLY public.menu_recipes
    ADD CONSTRAINT menu_recipes_pkey PRIMARY KEY (menu_id, dish_index);

ALTER TABLE ONLY public.option_catalog
    ADD CONSTRAINT option_catalog_pkey PRIMARY KEY (option_id);

ALTER TABLE ONLY public.option_policy_versions
    ADD CONSTRAINT option_policy_versions_pkey PRIMARY KEY (version);

ALTER TABLE ONLY public.payment_contexts
    ADD CONSTRAINT payment_contexts_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.payment_customers
    ADD CONSTRAINT payment_customers_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.payment_customers
    ADD CONSTRAINT payment_customers_provider_customer_unique UNIQUE (provider, livemode, provider_customer_id);

ALTER TABLE ONLY public.payment_customers
    ADD CONSTRAINT payment_customers_user_provider_unique UNIQUE (user_id, provider, livemode);

ALTER TABLE ONLY public.payment_events
    ADD CONSTRAINT payment_events_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.payment_events
    ADD CONSTRAINT payment_events_provider_event_unique UNIQUE (provider, provider_event_id);

ALTER TABLE ONLY public.payment_providers
    ADD CONSTRAINT payment_providers_pkey PRIMARY KEY (provider);

ALTER TABLE ONLY public.payment_refunds
    ADD CONSTRAINT payment_refunds_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.payment_refunds
    ADD CONSTRAINT payment_refunds_provider_refund_unique UNIQUE (provider, livemode, refund_id);

ALTER TABLE ONLY public.payment_routes
    ADD CONSTRAINT payment_routes_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.pdf_export_log
    ADD CONSTRAINT pdf_export_log_export_key_key UNIQUE (export_key);

ALTER TABLE ONLY public.pdf_export_log
    ADD CONSTRAINT pdf_export_log_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_user_id_key UNIQUE (user_id);

ALTER TABLE ONLY public.rate_limit_windows
    ADD CONSTRAINT rate_limit_windows_key_window_start_key UNIQUE (key, window_start);

ALTER TABLE ONLY public.rate_limit_windows
    ADD CONSTRAINT rate_limit_windows_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.saved_menus
    ADD CONSTRAINT saved_menus_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.subscription_refunds
    ADD CONSTRAINT subscription_refunds_pkey PRIMARY KEY (charge_id);

ALTER TABLE ONLY public.subscription_scheduled_changes
    ADD CONSTRAINT subscription_scheduled_changes_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.subscription_starts
    ADD CONSTRAINT subscription_starts_pkey PRIMARY KEY (stripe_subscription_id);

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_user_id_key UNIQUE (user_id);

ALTER TABLE ONLY public.usage_counters
    ADD CONSTRAINT usage_counters_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.usage_counters
    ADD CONSTRAINT usage_counters_user_id_key UNIQUE (user_id);

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_user_id_role_key UNIQUE (user_id, role);

ALTER TABLE ONLY public.waitlist_signups
    ADD CONSTRAINT waitlist_signups_email_feature_unique UNIQUE (email, feature);

ALTER TABLE ONLY public.waitlist_signups
    ADD CONSTRAINT waitlist_signups_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.app_settings_history
    ADD CONSTRAINT app_settings_history_key_fkey FOREIGN KEY (key) REFERENCES public.app_settings(key);

ALTER TABLE ONLY public.app_settings_history
    ADD CONSTRAINT app_settings_history_rolled_back_from_fkey FOREIGN KEY (rolled_back_from) REFERENCES public.app_settings_history(id);

ALTER TABLE ONLY public.billing_subscriptions
    ADD CONSTRAINT billing_subscriptions_provider_fkey FOREIGN KEY (provider) REFERENCES public.payment_providers(provider);

ALTER TABLE ONLY public.catalog_prices
    ADD CONSTRAINT catalog_prices_provider_fkey FOREIGN KEY (provider) REFERENCES public.payment_providers(provider);

ALTER TABLE ONLY public.entitlements
    ADD CONSTRAINT entitlements_menu_id_fkey FOREIGN KEY (menu_id) REFERENCES public.saved_menus(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.entitlements
    ADD CONSTRAINT entitlements_payment_id_fkey FOREIGN KEY (payment_id) REFERENCES public.payments(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.entitlements
    ADD CONSTRAINT entitlements_subscription_id_fkey FOREIGN KEY (subscription_id) REFERENCES public.billing_subscriptions(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.generation_requests
    ADD CONSTRAINT generation_requests_menu_id_fkey FOREIGN KEY (menu_id) REFERENCES public.saved_menus(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.menu_feedback
    ADD CONSTRAINT menu_feedback_menu_id_fkey FOREIGN KEY (menu_id) REFERENCES public.saved_menus(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.menu_purchases
    ADD CONSTRAINT menu_purchases_menu_id_fkey FOREIGN KEY (menu_id) REFERENCES public.saved_menus(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.menu_recipes
    ADD CONSTRAINT menu_recipes_menu_id_fkey FOREIGN KEY (menu_id) REFERENCES public.saved_menus(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.option_policy_versions
    ADD CONSTRAINT option_policy_versions_rolled_back_from_fkey FOREIGN KEY (rolled_back_from) REFERENCES public.option_policy_versions(version);

ALTER TABLE ONLY public.payment_contexts
    ADD CONSTRAINT payment_contexts_menu_id_fkey FOREIGN KEY (menu_id) REFERENCES public.saved_menus(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.payment_customers
    ADD CONSTRAINT payment_customers_provider_fkey FOREIGN KEY (provider) REFERENCES public.payment_providers(provider);

ALTER TABLE ONLY public.payment_events
    ADD CONSTRAINT payment_events_provider_fkey FOREIGN KEY (provider) REFERENCES public.payment_providers(provider);

ALTER TABLE ONLY public.payment_refunds
    ADD CONSTRAINT payment_refunds_payment_id_fkey FOREIGN KEY (payment_id) REFERENCES public.payments(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.payment_refunds
    ADD CONSTRAINT payment_refunds_provider_fkey FOREIGN KEY (provider) REFERENCES public.payment_providers(provider);

ALTER TABLE ONLY public.payment_routes
    ADD CONSTRAINT payment_routes_provider_fkey FOREIGN KEY (provider) REFERENCES public.payment_providers(provider);

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_menu_id_fkey FOREIGN KEY (menu_id) REFERENCES public.saved_menus(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_provider_fkey FOREIGN KEY (provider) REFERENCES public.payment_providers(provider);

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.saved_menus
    ADD CONSTRAINT saved_menus_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.subscription_scheduled_changes
    ADD CONSTRAINT subscription_scheduled_changes_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

CREATE UNIQUE INDEX billing_subscriptions_one_live_per_user_idx ON public.billing_subscriptions USING btree (user_id) WHERE ((user_id IS NOT NULL) AND (status = ANY (ARRAY['active'::text, 'trialing'::text, 'past_due'::text])));

CREATE INDEX billing_subscriptions_user_idx ON public.billing_subscriptions USING btree (user_id, updated_at DESC);

CREATE UNIQUE INDEX catalog_prices_one_active_per_slot_idx ON public.catalog_prices USING btree (product_key, cycle, provider, livemode, currency) WHERE (active = true);

CREATE UNIQUE INDEX entitlements_one_active_pass_per_menu_idx ON public.entitlements USING btree (menu_id) WHERE ((type = 'menu_pass'::text) AND (status = 'active'::text) AND (menu_id IS NOT NULL));

CREATE UNIQUE INDEX entitlements_one_active_subscription_per_user_idx ON public.entitlements USING btree (user_id) WHERE ((type = 'subscription'::text) AND (status = 'active'::text));

CREATE INDEX entitlements_user_status_idx ON public.entitlements USING btree (user_id, type, status);

CREATE INDEX generation_pending_cleanup ON public.generation_requests USING btree (created_at) WHERE (status = 'pending'::text);

CREATE INDEX idx_feedback_created_at ON public.feedback USING btree (created_at DESC);

CREATE INDEX idx_feedback_user_id ON public.feedback USING btree (user_id);

CREATE INDEX idx_menu_feedback_menu_id ON public.menu_feedback USING btree (menu_id);

CREATE INDEX idx_menu_feedback_user_id ON public.menu_feedback USING btree (user_id);

CREATE INDEX idx_menu_purchases_user_menu_status ON public.menu_purchases USING btree (user_id, menu_id, status);

CREATE INDEX idx_payment_contexts_expires_at ON public.payment_contexts USING btree (expires_at);

CREATE INDEX idx_payment_contexts_used_at ON public.payment_contexts USING btree (used_at) WHERE (used_at IS NOT NULL);

CREATE INDEX idx_payment_contexts_user_id ON public.payment_contexts USING btree (user_id);

CREATE INDEX idx_payment_refunds_payment_id ON public.payment_refunds USING btree (payment_id);

CREATE INDEX idx_rate_limit_windows_key_window ON public.rate_limit_windows USING btree (key, window_start);

CREATE INDEX idx_rate_limit_windows_window_start ON public.rate_limit_windows USING btree (window_start);

CREATE INDEX idx_saved_menus_draft_cleanup ON public.saved_menus USING btree (status, created_at) WHERE (status = 'draft'::public.menu_status);

CREATE INDEX idx_saved_menus_status ON public.saved_menus USING btree (status);

CREATE INDEX idx_saved_menus_user_id ON public.saved_menus USING btree (user_id);

CREATE INDEX idx_subscription_scheduled_changes_due ON public.subscription_scheduled_changes USING btree (livemode, status, effective_at) WHERE (status = ANY (ARRAY['pending'::text, 'processing'::text, 'failed'::text]));

CREATE UNIQUE INDEX idx_subscription_scheduled_changes_one_active ON public.subscription_scheduled_changes USING btree (provider, livemode, provider_subscription_id) WHERE (status = ANY (ARRAY['pending'::text, 'processing'::text]));

CREATE INDEX idx_subscriptions_user_id ON public.subscriptions USING btree (user_id);

CREATE INDEX idx_usage_counters_user_id ON public.usage_counters USING btree (user_id);

CREATE INDEX idx_waitlist_signups_email ON public.waitlist_signups USING btree (email);

CREATE INDEX menu_events_menu_type_time ON public.menu_events USING btree (menu_id, event_type, occurred_at);

CREATE INDEX menu_events_retention ON public.menu_events USING btree (occurred_at);

CREATE UNIQUE INDEX menu_purchases_one_paid_per_menu ON public.menu_purchases USING btree (menu_id) WHERE ((status = 'paid'::text) AND (menu_id IS NOT NULL));

CREATE INDEX payment_customers_user_idx ON public.payment_customers USING btree (user_id);

CREATE INDEX payment_events_raw_purge_idx ON public.payment_events USING btree (raw_purge_after) WHERE (raw IS NOT NULL);

CREATE INDEX payment_events_status_received_idx ON public.payment_events USING btree (status, received_at);

CREATE INDEX payment_routes_lookup_idx ON public.payment_routes USING btree (enabled, priority, kind, region, currency);

CREATE UNIQUE INDEX payments_one_paid_pass_per_menu_idx ON public.payments USING btree (menu_id) WHERE ((kind = 'menu_pass'::text) AND (status = 'paid'::text) AND (menu_id IS NOT NULL));

CREATE UNIQUE INDEX payments_provider_payment_ref_unique_idx ON public.payments USING btree (provider, livemode, provider_payment_ref) WHERE (provider_payment_ref IS NOT NULL);

CREATE UNIQUE INDEX payments_provider_session_unique_idx ON public.payments USING btree (provider, livemode, provider_session_id) WHERE (provider_session_id IS NOT NULL);

CREATE INDEX payments_subscription_idx ON public.payments USING btree (provider, livemode, provider_subscription_id) WHERE (provider_subscription_id IS NOT NULL);

CREATE INDEX payments_user_created_idx ON public.payments USING btree (user_id, created_at DESC);

CREATE INDEX pdf_export_log_user_created_idx ON public.pdf_export_log USING btree (user_id, created_at);

CREATE INDEX pdf_export_log_user_menu_created_idx ON public.pdf_export_log USING btree (user_id, menu_id, created_at);

CREATE INDEX saved_menus_deleted_purge_at_idx ON public.saved_menus USING btree (purge_at) WHERE (status = 'deleted'::public.menu_status);

CREATE INDEX subscription_refunds_subscription_idx ON public.subscription_refunds USING btree (stripe_subscription_id);

CREATE INDEX subscription_refunds_user_idx ON public.subscription_refunds USING btree (user_id, refunded_at DESC);

CREATE INDEX subscription_starts_user_paid_idx ON public.subscription_starts USING btree (user_id, first_paid_at DESC);

CREATE UNIQUE INDEX waitlist_signups_email_feature_idx ON public.waitlist_signups USING btree (email, feature);

CREATE UNIQUE INDEX waitlist_signups_email_unique ON public.waitlist_signups USING btree (lower(email));

-- ----------------------------------------------------------------------------
-- 6. Public Views (R4: intentional security-barrier view)
-- ----------------------------------------------------------------------------
CREATE VIEW public.option_policy_current WITH (security_invoker='false', security_barrier='true') AS
 SELECT version,
    policy,
    created_at
   FROM public.option_policy_versions
  ORDER BY version DESC
 LIMIT 1;

-- ----------------------------------------------------------------------------
-- 7. Public Functions (86 functions, including R1 set_menu_unshared)
-- ----------------------------------------------------------------------------
CREATE FUNCTION public.admin_feedback_quality_summary(p_days integer DEFAULT 90) RETURNS TABLE(locale text, currency text, model text, generator_version text, settings_version text, option_policy_version text, total_feedback bigint, thumbs_up bigint, thumbs_down bigint, avg_latency_ms numeric, failure_reasons jsonb)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
DECLARE
  v_days int := LEAST(GREATEST(COALESCE(p_days, 90), 1), 3650);
  v_since timestamptz := now() - make_interval(days => v_days);
BEGIN
  IF NOT public.has_role('admin') THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH scoped AS (
    SELECT
      COALESCE(NULLIF(m.input_data->>'language', ''), NULLIF(m.generation_meta->>'language', ''), 'unknown') AS locale,
      COALESCE(NULLIF(m.currency, ''), 'unknown') AS currency,
      COALESCE(NULLIF(gr.provenance->>'model', ''), 'unknown') AS model,
      COALESCE(NULLIF(gr.provenance->>'generator_version', ''), 'unknown') AS generator_version,
      COALESCE(NULLIF(gr.provenance->>'settings_version', ''), 'unknown') AS settings_version,
      COALESCE(NULLIF(gr.provenance->>'option_policy_version', ''), 'unknown') AS option_policy_version,
      f.rating,
      NULLIF(btrim(f.reason), '') AS reason,
      CASE
        WHEN (gr.provenance->>'latency_ms') ~ '^[0-9]+(\.[0-9]+)?$'
          THEN (gr.provenance->>'latency_ms')::numeric
        ELSE NULL
      END AS latency_ms
    FROM public.menu_feedback f
    LEFT JOIN public.saved_menus m
      ON m.id = f.menu_id
    LEFT JOIN LATERAL (
      SELECT g.provenance
      FROM public.generation_requests g
      WHERE g.menu_id = f.menu_id
        AND g.status = 'succeeded'
      ORDER BY g.updated_at DESC
      LIMIT 1
    ) gr ON TRUE
    WHERE f.updated_at >= v_since
  ),
  agg AS (
    SELECT
      s.locale,
      s.currency,
      s.model,
      s.generator_version,
      s.settings_version,
      s.option_policy_version,
      COUNT(*)::bigint AS total_feedback,
      COUNT(*) FILTER (WHERE s.rating = 'up')::bigint AS thumbs_up,
      COUNT(*) FILTER (WHERE s.rating = 'down')::bigint AS thumbs_down,
      ROUND(AVG(s.latency_ms), 1) AS avg_latency_ms
    FROM scoped s
    GROUP BY
      s.locale,
      s.currency,
      s.model,
      s.generator_version,
      s.settings_version,
      s.option_policy_version
  ),
  reason_counts AS (
    SELECT
      s.locale,
      s.currency,
      s.model,
      s.generator_version,
      s.settings_version,
      s.option_policy_version,
      s.reason,
      COUNT(*)::bigint AS reason_count
    FROM scoped s
    WHERE s.rating = 'down'
      AND s.reason IS NOT NULL
    GROUP BY
      s.locale,
      s.currency,
      s.model,
      s.generator_version,
      s.settings_version,
      s.option_policy_version,
      s.reason
  ),
  reasons_by_bucket AS (
    SELECT
      rc.locale,
      rc.currency,
      rc.model,
      rc.generator_version,
      rc.settings_version,
      rc.option_policy_version,
      jsonb_object_agg(rc.reason, rc.reason_count ORDER BY rc.reason) AS failure_reasons
    FROM reason_counts rc
    GROUP BY
      rc.locale,
      rc.currency,
      rc.model,
      rc.generator_version,
      rc.settings_version,
      rc.option_policy_version
  )
  SELECT
    a.locale,
    a.currency,
    a.model,
    a.generator_version,
    a.settings_version,
    a.option_policy_version,
    a.total_feedback,
    a.thumbs_up,
    a.thumbs_down,
    a.avg_latency_ms,
    COALESCE(rb.failure_reasons, '{}'::jsonb) AS failure_reasons
  FROM agg a
  LEFT JOIN reasons_by_bucket rb
    ON rb.locale = a.locale
    AND rb.currency = a.currency
    AND rb.model = a.model
    AND rb.generator_version = a.generator_version
    AND rb.settings_version = a.settings_version
    AND rb.option_policy_version = a.option_policy_version
  ORDER BY
    a.total_feedback DESC,
    a.thumbs_down DESC,
    a.locale ASC,
    a.model ASC;
END;
$_$;

CREATE FUNCTION public.admin_grant_entitlement(p_user_id uuid, p_type text, p_menu_id uuid DEFAULT NULL::uuid, p_tier text DEFAULT NULL::text, p_duration_days integer DEFAULT NULL::integer, p_reason text DEFAULT 'admin_grant'::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_entitlement_id uuid;
  v_starts_at timestamptz := now();
  v_ends_at timestamptz;
  v_existing_owner uuid;
BEGIN
  -- 1. Authorization: admin only
  IF NOT public.has_role('admin') THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'user_id_required' USING ERRCODE = '22023';
  END IF;

  IF length(trim(COALESCE(p_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'change_reason_required' USING ERRCODE = '22023';
  END IF;

  IF p_duration_days IS NOT NULL AND p_duration_days > 0 THEN
    v_ends_at := v_starts_at + (p_duration_days || ' days')::interval;
  END IF;

  -- 2. Dispatch based on entitlement type
  IF p_type = 'menu_pass' THEN
    IF p_menu_id IS NULL THEN
      RAISE EXCEPTION 'menu_id_required_for_menu_pass' USING ERRCODE = '22023';
    END IF;
    IF p_tier IS NOT NULL THEN
      RAISE EXCEPTION 'tier_not_allowed_for_menu_pass' USING ERRCODE = '22023';
    END IF;

    -- Ensure menu exists
    IF NOT EXISTS (SELECT 1 FROM public.saved_menus WHERE id = p_menu_id) THEN
      RAISE EXCEPTION 'menu_not_found' USING ERRCODE = '22023';
    END IF;

    -- Check if active menu_pass already exists on this menu for a different user
    SELECT user_id INTO v_existing_owner
      FROM public.entitlements
     WHERE menu_id = p_menu_id
       AND type = 'menu_pass'
       AND status = 'active';

    IF FOUND AND v_existing_owner <> p_user_id THEN
      RAISE EXCEPTION 'entitlement_already_active_for_different_user' USING ERRCODE = '23505';
    END IF;

    INSERT INTO public.entitlements (
      user_id,
      type,
      menu_id,
      tier,
      status,
      source,
      admin_actor,
      admin_reason,
      starts_at,
      ends_at
    ) VALUES (
      p_user_id,
      'menu_pass',
      p_menu_id,
      NULL,
      'active',
      'admin',
      auth.uid(),
      p_reason,
      v_starts_at,
      v_ends_at
    )
    ON CONFLICT (menu_id) WHERE type = 'menu_pass' AND status = 'active' AND menu_id IS NOT NULL
    DO UPDATE SET
      user_id = EXCLUDED.user_id,
      status = 'active',
      admin_actor = EXCLUDED.admin_actor,
      admin_reason = EXCLUDED.admin_reason,
      ends_at = EXCLUDED.ends_at,
      revoked_at = NULL,
      revoked_reason = NULL,
      updated_at = now()
    RETURNING id INTO v_entitlement_id;

  ELSIF p_type = 'subscription' THEN
    IF p_tier IS NULL OR p_tier NOT IN ('home_chef', 'pro_host') THEN
      RAISE EXCEPTION 'invalid_subscription_tier' USING ERRCODE = '22023';
    END IF;
    IF p_menu_id IS NOT NULL THEN
      RAISE EXCEPTION 'menu_id_not_allowed_for_subscription' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.entitlements (
      user_id,
      type,
      tier,
      status,
      source,
      admin_actor,
      admin_reason,
      starts_at,
      ends_at
    ) VALUES (
      p_user_id,
      'subscription',
      p_tier,
      'active',
      'admin',
      auth.uid(),
      p_reason,
      v_starts_at,
      v_ends_at
    )
    ON CONFLICT (user_id) WHERE type = 'subscription' AND status = 'active'
    DO UPDATE SET
      tier = EXCLUDED.tier,
      admin_actor = EXCLUDED.admin_actor,
      admin_reason = EXCLUDED.admin_reason,
      ends_at = EXCLUDED.ends_at,
      revoked_at = NULL,
      revoked_reason = NULL,
      updated_at = now()
    RETURNING id INTO v_entitlement_id;

  ELSE
    RAISE EXCEPTION 'invalid_entitlement_type' USING ERRCODE = '22023';
  END IF;

  RETURN v_entitlement_id;
END;
$$;

CREATE FUNCTION public.admin_list_pdf_exports(p_limit integer DEFAULT 100) RETURNS TABLE(exported_at timestamp with time zone, menu_pass_at_export boolean, menu_id_prefix text, has_subscription boolean)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_limit int := LEAST(GREATEST(COALESCE(p_limit, 100), 1), 1000);
BEGIN
  IF NOT public.has_role('admin') THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    l.created_at AS exported_at,
    l.menu_pass_at_export,
    left(l.menu_id::text, 8) AS menu_id_prefix,
    (l.subscription_id IS NOT NULL) AS has_subscription
  FROM public.pdf_export_log l
  ORDER BY l.created_at DESC
  LIMIT v_limit;
END;
$$;

CREATE FUNCTION public.admin_refund_eligibility(p_email text, p_as_of timestamp with time zone DEFAULT NULL::timestamp with time zone) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_user uuid;
  v_email text := lower(btrim(COALESCE(p_email, '')));
  v_as_of timestamptz := COALESCE(p_as_of, now());
BEGIN
  IF NOT public.has_role('admin') THEN RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501'; END IF;
  IF v_email = '' THEN RAISE EXCEPTION 'invalid_email' USING ERRCODE = '22023'; END IF;
  SELECT u.id INTO v_user FROM auth.users u WHERE lower(u.email) = v_email LIMIT 1;
  IF v_user IS NULL THEN
    RETURN jsonb_build_object('accountDeleted', true, 'email', v_email, 'asOf', v_as_of,
      'message', 'no export records (account deleted)', 'subscription', NULL, 'menuPasses', '[]'::jsonb);
  END IF;
  RETURN jsonb_build_object('accountDeleted', false, 'email', v_email, 'userId', v_user)
         || public.refund_eligibility_for(v_user, v_as_of);
END $$;

CREATE FUNCTION public.admin_revoke_entitlement(p_entitlement_id uuid, p_reason text DEFAULT 'admin_revoke'::text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_target_id uuid;
BEGIN
  -- 1. Authorization: admin only
  IF NOT public.has_role('admin') THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501';
  END IF;

  IF p_entitlement_id IS NULL THEN
    RAISE EXCEPTION 'entitlement_id_required' USING ERRCODE = '22023';
  END IF;

  IF length(trim(COALESCE(p_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'change_reason_required' USING ERRCODE = '22023';
  END IF;

  -- 2. Update status to revoked (trigger stamps revoked_at)
  UPDATE public.entitlements
     SET status = 'revoked',
         revoked_reason = p_reason,
         admin_actor = auth.uid(),
         updated_at = now()
   WHERE id = p_entitlement_id
     AND status = 'active'
  RETURNING id INTO v_target_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'active_entitlement_not_found' USING ERRCODE = 'P0002';
  END IF;

  RETURN true;
END;
$$;

CREATE FUNCTION public.apply_payment_event(p_event_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $_$
DECLARE
  v_evt public.payment_events%ROWTYPE;
  v_norm jsonb;
  v_type text;
  v_user_id uuid;
  v_provider text;
  v_livemode boolean;
  v_provider_event_id text;
  v_payment jsonb;
  v_sub jsonb;
  v_provider_session_id text;
  v_provider_payment_ref text;
  v_provider_sub_id text;
  v_provider_customer_id text;
  v_menu_id uuid;
  v_amount_cents integer;
  v_currency text;
  v_tax_cents integer;
  v_refunded_amount_cents integer;
  v_refund_delta integer;
  v_total_refunded integer;
  v_refund_id text;
  v_reason text;
  v_receipt_url text;
  v_lock_key bigint;
  v_followups jsonb := '[]'::jsonb;
  v_ent_id uuid;
  v_tombstone_payment_id uuid;
  v_sub_user_id uuid;
  v_sub_tier text;
  v_sub_cycle text;
  v_sub_status text;
  v_sub_period_start timestamptz;
  v_sub_period_end timestamptz;
  v_sub_cancel_at_end boolean;
  v_sub_cancel_at timestamptz;
  v_sub_canceled_at timestamptz;
  v_sub_price_id text;
  v_sub_row_exists boolean := false;
  v_evt_occurred_at timestamptz;
  v_existing_payment public.payments%ROWTYPE;
  v_conflict_status text;
BEGIN
  -- Lock event row for update
  SELECT * INTO v_evt FROM public.payment_events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'payment_event_not_found: %', p_event_id USING ERRCODE = 'P0002';
  END IF;

  IF v_evt.status IN ('processed', 'ignored') THEN
    RETURN jsonb_build_object(
      'status', CASE WHEN v_evt.status = 'processed' THEN 'already_processed' ELSE 'already_ignored' END,
      'event_id', p_event_id
    );
  END IF;

  v_norm := v_evt.normalized;
  v_type := v_norm->>'type';
  v_provider := v_evt.provider;
  v_livemode := v_evt.livemode;
  v_provider_event_id := v_evt.provider_event_id;
  v_user_id := (v_norm->>'userId')::uuid;

  v_payment := v_norm->'payment';
  v_sub := v_norm->'subscription';

  IF v_payment IS NOT NULL THEN
    v_provider_session_id := v_payment->>'providerSessionId';
    v_provider_payment_ref := v_payment->>'providerPaymentRef';
    v_provider_sub_id := v_payment->>'providerSubscriptionId';
    v_menu_id := (v_payment->>'menuId')::uuid;
    v_amount_cents := (v_payment->>'amountCents')::integer;
    v_currency := COALESCE(v_payment->>'currency', 'USD');
    v_tax_cents := COALESCE((v_payment->>'taxCents')::integer, 0);
    v_refunded_amount_cents := COALESCE((v_payment->>'refundedAmountCents')::integer, 0);
    v_refund_id := v_payment->>'refundId';
    v_reason := v_payment->>'reason';
    v_receipt_url := v_payment->>'receiptUrl';
  END IF;

  IF v_sub IS NOT NULL THEN
    v_provider_sub_id := COALESCE(v_provider_sub_id, v_sub->>'providerSubscriptionId');
    v_provider_customer_id := COALESCE(v_norm->>'providerCustomerId', v_sub->>'providerCustomerId');
    v_sub_status := v_sub->>'status';
    v_sub_period_start := (v_sub->>'currentPeriodStart')::timestamptz;
    v_sub_period_end := (v_sub->>'currentPeriodEnd')::timestamptz;
    v_sub_cancel_at_end := COALESCE((v_sub->>'cancelAtPeriodEnd')::boolean, false);
    v_sub_cancel_at := CASE
      WHEN NULLIF(v_sub->>'cancelAt', '') IS NOT NULL THEN (v_sub->>'cancelAt')::timestamptz
      WHEN (v_evt.raw->'data'->'object'->>'cancel_at') ~ '^[0-9]+$' THEN to_timestamp((v_evt.raw->'data'->'object'->>'cancel_at')::bigint)
      ELSE NULL
    END;
    v_sub_canceled_at := (v_sub->>'canceledAt')::timestamptz;
  END IF;

  IF v_provider_customer_id IS NULL AND v_norm ? 'providerCustomerId' THEN
    v_provider_customer_id := v_norm->>'providerCustomerId';
  END IF;

  -- Establish advisory lock key based on payment ref, session, or subscription id
  v_lock_key := ('x' || substr(md5(v_provider || ':' || COALESCE(v_provider_sub_id, v_provider_payment_ref, v_provider_session_id, v_provider_event_id)), 1, 15))::bit(64)::bigint;
  PERFORM pg_advisory_xact_lock(v_lock_key);

  -- Store customer mapping if customer and user are present
  IF v_user_id IS NOT NULL AND v_provider_customer_id IS NOT NULL AND btrim(v_provider_customer_id) <> '' THEN
    INSERT INTO public.payment_customers (user_id, provider, livemode, provider_customer_id)
    VALUES (v_user_id, v_provider, v_livemode, v_provider_customer_id)
    ON CONFLICT (provider, livemode, provider_customer_id) DO NOTHING;
  END IF;

  -- Fallback user lookup if missing from event custom data
  IF v_user_id IS NULL AND v_provider_customer_id IS NOT NULL THEN
    SELECT user_id INTO v_user_id
      FROM public.payment_customers
     WHERE provider = v_provider AND livemode = v_livemode AND provider_customer_id = v_provider_customer_id;
  END IF;

  -- EVENT MATRIX APPLICATION
  CASE v_type
    WHEN 'checkout.completed' THEN
      -- Find existing payment row by session ID or payment ref
      SELECT * INTO v_existing_payment
        FROM public.payments
       WHERE provider = v_provider AND livemode = v_livemode
         AND ((v_provider_session_id IS NOT NULL AND provider_session_id = v_provider_session_id)
              OR (v_provider_payment_ref IS NOT NULL AND provider_payment_ref = v_provider_payment_ref))
       ORDER BY (provider_session_id = v_provider_session_id) DESC NULLS LAST
       LIMIT 1
       FOR UPDATE;

      IF FOUND THEN
        v_user_id := COALESCE(v_user_id, v_existing_payment.user_id);
        v_menu_id := COALESCE(v_menu_id, v_existing_payment.menu_id);

        -- If already refunded or disputed, ignore checkout.completed
        IF v_existing_payment.status IN ('refunded', 'disputed') THEN
          v_evt.status := 'ignored';
        ELSE
          v_conflict_status := NULL;
          IF v_provider_payment_ref IS NOT NULL THEN
            SELECT status INTO v_conflict_status
              FROM public.payments
             WHERE provider = v_provider
               AND livemode = v_livemode
               AND provider_payment_ref = v_provider_payment_ref
               AND id <> v_existing_payment.id
             LIMIT 1;
          END IF;

          IF v_conflict_status IN ('refunded', 'disputed', 'partially_refunded') THEN
            v_evt.status := 'ignored';
          ELSE
            UPDATE public.payments
               SET status = 'paid',
                   provider_payment_ref = CASE
                     WHEN provider_payment_ref IS NOT NULL THEN provider_payment_ref
                     WHEN v_provider_payment_ref IS NOT NULL AND v_conflict_status IS NULL THEN v_provider_payment_ref
                     ELSE NULL
                   END,
                   provider_subscription_id = COALESCE(provider_subscription_id, v_provider_sub_id),
                   amount_cents = COALESCE(v_amount_cents, amount_cents),
                   currency = COALESCE(v_currency, currency),
                   tax_cents = COALESCE(v_tax_cents, tax_cents),
                   receipt_url = COALESCE(v_receipt_url, receipt_url),
                   paid_at = COALESCE(paid_at, now()),
                   updated_at = now()
             WHERE id = v_existing_payment.id;

            -- Grant menu_pass entitlement if kind is menu_pass
            IF v_existing_payment.kind = 'menu_pass' AND v_menu_id IS NOT NULL THEN
              INSERT INTO public.entitlements (user_id, type, menu_id, status, source, payment_id)
              VALUES (v_user_id, 'menu_pass', v_menu_id, 'active', 'payment', v_existing_payment.id)
              ON CONFLICT (menu_id) WHERE type = 'menu_pass' AND status = 'active' AND menu_id IS NOT NULL
              DO UPDATE SET status = 'active', updated_at = now();
            END IF;
          END IF;
        END IF;
      ELSE
        -- Insert new payment row if not found (e.g. direct webhook before return)
        IF v_user_id IS NULL THEN
          RAISE EXCEPTION 'unknown_customer' USING ERRCODE = 'P0002';
        END IF;

        INSERT INTO public.payments (
          user_id, provider, livemode, kind, provider_session_id, provider_payment_ref,
          provider_subscription_id, menu_id, status, amount_cents, currency, tax_cents, receipt_url, paid_at
        ) VALUES (
          v_user_id, v_provider, v_livemode,
          CASE WHEN v_provider_sub_id IS NOT NULL THEN 'subscription' ELSE 'menu_pass' END,
          v_provider_session_id, v_provider_payment_ref, v_provider_sub_id, v_menu_id,
          'paid', COALESCE(v_amount_cents, 0), v_currency, v_tax_cents, v_receipt_url, now()
        ) RETURNING id INTO v_ent_id;

        IF v_menu_id IS NOT NULL THEN
          INSERT INTO public.entitlements (user_id, type, menu_id, status, source, payment_id)
          VALUES (v_user_id, 'menu_pass', v_menu_id, 'active', 'payment', v_ent_id)
          ON CONFLICT (menu_id) WHERE type = 'menu_pass' AND status = 'active' AND menu_id IS NOT NULL
          DO UPDATE SET status = 'active', updated_at = now();
        END IF;
      END IF;

    WHEN 'checkout.failed', 'checkout.expired' THEN
      UPDATE public.payments
         SET status = CASE WHEN v_type = 'checkout.expired' THEN 'expired' ELSE 'failed' END,
             updated_at = now()
       WHERE provider = v_provider AND livemode = v_livemode
         AND ((v_provider_session_id IS NOT NULL AND provider_session_id = v_provider_session_id)
              OR (v_provider_payment_ref IS NOT NULL AND provider_payment_ref = v_provider_payment_ref))
         AND status = 'pending';

    WHEN 'payment.succeeded' THEN
      -- Renewal charge or recurring invoice payment
      IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'unknown_customer' USING ERRCODE = 'P0002';
      END IF;

      IF v_amount_cents IS NOT NULL THEN
        INSERT INTO public.payments (
          user_id, provider, livemode, kind, provider_session_id, provider_payment_ref,
          provider_subscription_id, menu_id, status, amount_cents, currency, tax_cents, receipt_url, paid_at
        ) VALUES (
          v_user_id, v_provider, v_livemode,
          CASE WHEN v_provider_sub_id IS NOT NULL THEN 'subscription' ELSE 'menu_pass' END,
          v_provider_session_id, v_provider_payment_ref, v_provider_sub_id, v_menu_id,
          'paid', v_amount_cents, v_currency, v_tax_cents, v_receipt_url, now()
        )
        ON CONFLICT (provider, livemode, provider_payment_ref) WHERE provider_payment_ref IS NOT NULL
        DO UPDATE SET status = 'paid', updated_at = now()
        WHERE public.payments.status NOT IN ('refunded', 'partially_refunded', 'disputed');
      END IF;

    WHEN 'subscription.created', 'subscription.updated' THEN
      v_evt_occurred_at := CASE
        WHEN NULLIF(btrim(v_norm->>'occurredAt'), '') IS NOT NULL THEN (v_norm->>'occurredAt')::timestamptz
        ELSE NULL
      END;

      SELECT true, bs.user_id
        INTO v_sub_row_exists, v_sub_user_id
        FROM public.billing_subscriptions bs
       WHERE bs.provider = v_provider
         AND bs.livemode = v_livemode
         AND bs.provider_subscription_id = v_provider_sub_id
       LIMIT 1;
      v_sub_row_exists := COALESCE(v_sub_row_exists, false);

      IF v_sub_row_exists
         AND v_evt_occurred_at IS NOT NULL
         AND v_provider_sub_id IS NOT NULL
         AND EXISTS (
           SELECT 1
             FROM public.payment_events pe
            WHERE pe.provider = v_provider
              AND pe.livemode = v_livemode
              AND pe.status = 'processed'
              AND pe.id <> p_event_id
              AND pe.normalized->>'type' IN ('subscription.created', 'subscription.updated', 'subscription.canceled')
              AND COALESCE(
                    pe.normalized->'subscription'->>'providerSubscriptionId',
                    pe.normalized->'payment'->>'providerSubscriptionId'
                  ) = v_provider_sub_id
              AND NULLIF(btrim(pe.normalized->>'occurredAt'), '') IS NOT NULL
              AND (pe.normalized->>'occurredAt')::timestamptz > v_evt_occurred_at
         ) THEN
        v_user_id := COALESCE(v_user_id, v_sub_user_id);
        v_evt.status := 'ignored';
      ELSE
        v_sub_price_id := CASE
          WHEN v_sub IS NOT NULL THEN NULLIF(btrim(v_sub->>'providerPriceId'), '')
          ELSE NULL
        END;

        -- Resolve tier and cycle from catalog_prices using provider_price_id
        v_sub_tier := NULL;
        v_sub_cycle := NULL;
        IF v_sub_price_id IS NOT NULL THEN
          SELECT CASE
                   WHEN product_key = 'subscription.home_chef' THEN 'home_chef'
                   WHEN product_key = 'subscription.pro_host' THEN 'pro_host'
                   ELSE NULL
                 END, cycle
            INTO v_sub_tier, v_sub_cycle
            FROM public.catalog_prices
           WHERE provider = v_provider
             AND livemode = v_livemode
             AND provider_price_id = v_sub_price_id
           LIMIT 1;

          IF v_sub_tier IS NULL OR v_sub_cycle IS NULL THEN
            RAISE EXCEPTION 'unknown_catalog_price:%', v_sub_price_id USING ERRCODE = 'P0002';
          END IF;
        ELSIF NOT v_sub_row_exists THEN
          RAISE EXCEPTION 'unknown_catalog_price:missing' USING ERRCODE = 'P0002';
        END IF;

        v_sub_tier := COALESCE(v_sub_tier, 'home_chef');
        v_sub_cycle := COALESCE(v_sub_cycle, 'monthly');
        v_sub_status := COALESCE(v_sub_status, 'active');

        -- Upsert billing_subscriptions
        INSERT INTO public.billing_subscriptions (
          user_id, provider, livemode, provider_subscription_id, provider_customer_id, provider_price_id,
          tier, billing_cycle, status, current_period_start, current_period_end, cancel_at_period_end,
          cancel_at, canceled_at, first_paid_at, first_cycle_end
        ) VALUES (
          v_user_id, v_provider, v_livemode, v_provider_sub_id, v_provider_customer_id, v_sub_price_id,
          v_sub_tier, v_sub_cycle, v_sub_status, v_sub_period_start, v_sub_period_end, v_sub_cancel_at_end,
          v_sub_cancel_at, v_sub_canceled_at,
          CASE WHEN v_sub_status IN ('active', 'trialing') THEN COALESCE(v_sub_period_start, now()) ELSE NULL END,
          CASE WHEN v_sub_status IN ('active', 'trialing') THEN COALESCE(v_sub_period_end, now() + interval '30 days') ELSE NULL END
        )
        ON CONFLICT (provider, livemode, provider_subscription_id)
        DO UPDATE SET
          user_id = COALESCE(billing_subscriptions.user_id, EXCLUDED.user_id),
          provider_price_id = COALESCE(EXCLUDED.provider_price_id, billing_subscriptions.provider_price_id),
          tier = CASE
            WHEN EXCLUDED.provider_price_id IS NOT NULL THEN EXCLUDED.tier
            ELSE billing_subscriptions.tier
          END,
          billing_cycle = CASE
            WHEN EXCLUDED.provider_price_id IS NOT NULL THEN EXCLUDED.billing_cycle
            ELSE billing_subscriptions.billing_cycle
          END,
          status = EXCLUDED.status,
          current_period_start = COALESCE(EXCLUDED.current_period_start, billing_subscriptions.current_period_start),
          current_period_end = COALESCE(EXCLUDED.current_period_end, billing_subscriptions.current_period_end),
          cancel_at_period_end = EXCLUDED.cancel_at_period_end,
          cancel_at = EXCLUDED.cancel_at,
          canceled_at = EXCLUDED.canceled_at,
          updated_at = now()
        RETURNING id, user_id, status, tier INTO v_ent_id, v_user_id, v_sub_status, v_sub_tier;

        IF v_user_id IS NULL AND v_sub_status IN ('active', 'trialing', 'past_due') THEN
          RAISE EXCEPTION 'unknown_customer' USING ERRCODE = 'P0002';
        END IF;

        -- Update or grant subscription entitlement
        IF v_user_id IS NOT NULL THEN
          IF v_sub_status IN ('active', 'trialing', 'past_due') THEN
            INSERT INTO public.entitlements (user_id, type, tier, status, source, subscription_id, starts_at, ends_at)
            VALUES (v_user_id, 'subscription', v_sub_tier, 'active', 'subscription', v_ent_id, COALESCE(v_sub_period_start, now()), v_sub_period_end)
            ON CONFLICT (user_id) WHERE type = 'subscription' AND status = 'active'
            DO UPDATE SET
              tier = EXCLUDED.tier,
              ends_at = EXCLUDED.ends_at,
              updated_at = now();
          ELSE
            UPDATE public.entitlements
               SET status = 'ended', updated_at = now()
             WHERE user_id = v_user_id AND type = 'subscription' AND status = 'active';
          END IF;
        END IF;
      END IF;

    WHEN 'subscription.canceled' THEN
      UPDATE public.billing_subscriptions
         SET status = 'canceled',
             cancel_at_period_end = false,
             cancel_at = NULL,
             canceled_at = COALESCE(v_sub_canceled_at, now()),
             updated_at = now()
       WHERE provider = v_provider AND livemode = v_livemode AND provider_subscription_id = v_provider_sub_id
       RETURNING user_id INTO v_sub_user_id;

      v_user_id := COALESCE(v_user_id, v_sub_user_id);

      IF v_user_id IS NOT NULL THEN
        UPDATE public.entitlements
           SET status = 'ended', updated_at = now()
         WHERE user_id = v_user_id AND type = 'subscription' AND status = 'active';
      END IF;

    WHEN 'payment.refunded' THEN
      -- Find payment row by ref or session
      SELECT * INTO v_existing_payment
        FROM public.payments
       WHERE provider = v_provider AND livemode = v_livemode
         AND ((v_provider_payment_ref IS NOT NULL AND provider_payment_ref = v_provider_payment_ref)
              OR (v_provider_session_id IS NOT NULL AND provider_session_id = v_provider_session_id))
       LIMIT 1
       FOR UPDATE;

      v_refund_delta := COALESCE(NULLIF(v_refunded_amount_cents, 0), v_amount_cents, 0);

      IF FOUND THEN
        v_user_id := v_existing_payment.user_id;
        v_menu_id := v_existing_payment.menu_id;
        v_provider_sub_id := COALESCE(v_provider_sub_id, v_existing_payment.provider_subscription_id);

        IF v_provider = 'paddle' AND v_refund_id IS NOT NULL AND btrim(v_refund_id) <> '' AND v_refund_delta > 0 THEN
          -- Paddle refunds are incremental per-adjustment; deduplicate by (provider, livemode, refund_id) and sum.
          INSERT INTO public.payment_refunds (
            payment_id, provider, livemode, refund_id, amount_cents, currency, reason, occurred_at
          ) VALUES (
            v_existing_payment.id, v_provider, v_livemode, v_refund_id, v_refund_delta,
            v_currency, v_reason, COALESCE(NULLIF(v_norm->>'occurredAt', '')::timestamptz, now())
          )
          ON CONFLICT (provider, livemode, refund_id) DO NOTHING;

          SELECT LEAST(v_existing_payment.amount_cents, COALESCE(SUM(amount_cents), 0))
            INTO v_total_refunded
            FROM public.payment_refunds
           WHERE payment_id = v_existing_payment.id;

          UPDATE public.payments
             SET status = 'refunded',
                 refunded_amount_cents = GREATEST(refunded_amount_cents, v_total_refunded),
                 refund_id = COALESCE(v_refund_id, refund_id),
                 refund_reason = COALESCE(v_reason, refund_reason),
                 refunded_at = COALESCE(refunded_at, now()),
                 updated_at = now()
           WHERE id = v_existing_payment.id;
        ELSE
          -- Cumulative refund providers (Stripe charge.refunded) or legacy events without refund_id.
          UPDATE public.payments
             SET status = 'refunded',
                 refunded_amount_cents = GREATEST(
                   refunded_amount_cents,
                   LEAST(amount_cents, COALESCE(NULLIF(v_refund_delta, 0), amount_cents))
                 ),
                 refund_id = COALESCE(v_refund_id, refund_id),
                 refund_reason = COALESCE(v_reason, refund_reason),
                 refunded_at = COALESCE(refunded_at, now()),
                 updated_at = now()
           WHERE id = v_existing_payment.id;
        END IF;
      ELSE
        -- Tombstone row if refund arrives before checkout
        IF v_user_id IS NOT NULL THEN
          INSERT INTO public.payments (
            user_id, provider, livemode, kind, provider_session_id, provider_payment_ref,
            provider_subscription_id, menu_id, status, amount_cents, currency, refunded_amount_cents,
            refund_id, refund_reason, refunded_at
          ) VALUES (
            v_user_id, v_provider, v_livemode,
            CASE WHEN v_provider_sub_id IS NOT NULL THEN 'subscription' ELSE 'menu_pass' END,
            v_provider_session_id, v_provider_payment_ref, v_provider_sub_id, v_menu_id,
            'refunded', COALESCE(v_amount_cents, 0), v_currency, COALESCE(NULLIF(v_refund_delta, 0), COALESCE(v_amount_cents, 0)),
            v_refund_id, v_reason, now()
          ) RETURNING id INTO v_tombstone_payment_id;

          IF v_provider = 'paddle' AND v_refund_id IS NOT NULL AND btrim(v_refund_id) <> '' AND v_refund_delta > 0 THEN
            INSERT INTO public.payment_refunds (
              payment_id, provider, livemode, refund_id, amount_cents, currency, reason, occurred_at
            ) VALUES (
              v_tombstone_payment_id, v_provider, v_livemode, v_refund_id, v_refund_delta,
              v_currency, v_reason, COALESCE(NULLIF(v_norm->>'occurredAt', '')::timestamptz, now())
            )
            ON CONFLICT (provider, livemode, refund_id) DO NOTHING;
          END IF;
        END IF;
      END IF;

      -- Revoke entitlements (v1 decision: any payment.refunded revokes access)
      IF v_menu_id IS NOT NULL AND v_user_id IS NOT NULL THEN
        UPDATE public.entitlements
           SET status = 'revoked', revoked_reason = 'refund', revoked_at = now(), updated_at = now()
         WHERE user_id = v_user_id AND menu_id = v_menu_id AND type = 'menu_pass';
      END IF;

      IF v_provider_sub_id IS NOT NULL THEN
        UPDATE public.billing_subscriptions
           SET status = 'canceled', canceled_at = now(), updated_at = now()
         WHERE provider = v_provider AND livemode = v_livemode AND provider_subscription_id = v_provider_sub_id
         RETURNING id, user_id INTO v_ent_id, v_sub_user_id;

        v_user_id := COALESCE(v_user_id, v_sub_user_id);

        IF v_user_id IS NOT NULL AND v_ent_id IS NOT NULL THEN
          UPDATE public.entitlements
             SET status = 'revoked', revoked_reason = 'refund', revoked_at = now(), updated_at = now()
           WHERE user_id = v_user_id AND type = 'subscription' AND subscription_id = v_ent_id;
        END IF;

        -- Record provider follow-up to cancel at provider
        v_followups := jsonb_build_array(jsonb_build_object(
          'action', 'cancel_subscription',
          'provider', v_provider,
          'provider_subscription_id', v_provider_sub_id
        ));
      END IF;

    WHEN 'payment.disputed' THEN
      SELECT * INTO v_existing_payment
        FROM public.payments
       WHERE provider = v_provider AND livemode = v_livemode
         AND ((v_provider_payment_ref IS NOT NULL AND provider_payment_ref = v_provider_payment_ref)
              OR (v_provider_session_id IS NOT NULL AND provider_session_id = v_provider_session_id))
       LIMIT 1
       FOR UPDATE;

      IF FOUND THEN
        v_user_id := v_existing_payment.user_id;
        v_menu_id := v_existing_payment.menu_id;
        v_provider_sub_id := COALESCE(v_provider_sub_id, v_existing_payment.provider_subscription_id);

        UPDATE public.payments
           SET status = 'disputed', updated_at = now()
         WHERE id = v_existing_payment.id;
      END IF;

      IF v_menu_id IS NOT NULL AND v_user_id IS NOT NULL THEN
        UPDATE public.entitlements
           SET status = 'revoked', revoked_reason = 'dispute', revoked_at = now(), updated_at = now()
         WHERE user_id = v_user_id AND menu_id = v_menu_id AND type = 'menu_pass';
      END IF;

      IF v_provider_sub_id IS NOT NULL THEN
        UPDATE public.billing_subscriptions
           SET status = 'canceled', canceled_at = now(), updated_at = now()
         WHERE provider = v_provider AND livemode = v_livemode AND provider_subscription_id = v_provider_sub_id
         RETURNING id, user_id INTO v_ent_id, v_sub_user_id;

        v_user_id := COALESCE(v_user_id, v_sub_user_id);

        IF v_user_id IS NOT NULL AND v_ent_id IS NOT NULL THEN
          UPDATE public.entitlements
             SET status = 'revoked', revoked_reason = 'dispute', revoked_at = now(), updated_at = now()
           WHERE user_id = v_user_id AND type = 'subscription' AND subscription_id = v_ent_id;
        END IF;
      END IF;

    WHEN 'payment.dispute_resolved' THEN
      -- Record only; no automatic restore
      UPDATE public.payments
         SET updated_at = now()
       WHERE provider = v_provider AND livemode = v_livemode
         AND ((v_provider_payment_ref IS NOT NULL AND provider_payment_ref = v_provider_payment_ref)
              OR (v_provider_session_id IS NOT NULL AND provider_session_id = v_provider_session_id));

    WHEN 'unknown' THEN
      v_evt.status := 'ignored';

    ELSE
      v_evt.status := 'ignored';
  END CASE;

  -- Mark event as processed (or ignored) and record followups
  IF v_evt.status IS DISTINCT FROM 'ignored' THEN
    v_evt.status := 'processed';
  END IF;

  UPDATE public.payment_events
     SET status = v_evt.status,
         followups = v_followups,
         processed_at = now(),
         updated_at = now()
   WHERE id = p_event_id;

  -- Emit server event into public.menu_events for analytics
  IF v_type IN ('checkout.completed', 'payment.succeeded', 'subscription.created') THEN
    PERFORM public.emit_menu_event('purchase_completed', v_user_id, v_menu_id, jsonb_build_object(
      'purchase_id', COALESCE(v_provider_payment_ref, v_provider_session_id, v_provider_event_id),
      'amount_cents', v_amount_cents,
      'currency', v_currency
    ), 'p1-wp03a');
  ELSIF v_type = 'payment.refunded' THEN
    PERFORM public.emit_menu_event('refund_issued', v_user_id, v_menu_id, jsonb_build_object(
      'purchase_id', COALESCE(v_provider_payment_ref, v_provider_session_id, v_provider_event_id),
      'amount_cents', v_amount_cents,
      'currency', v_currency
    ), 'p1-wp03a');
  ELSIF v_type = 'subscription.canceled' THEN
    PERFORM public.emit_menu_event('subscription_canceled', v_user_id, NULL, jsonb_build_object(
      'reason_code', 'canceled'
    ), 'p1-wp03a');
  END IF;

  RETURN jsonb_build_object(
    'status', v_evt.status,
    'event_id', p_event_id,
    'type', v_type,
    'followups', v_followups
  );
EXCEPTION
  WHEN OTHERS THEN
    IF SQLERRM LIKE 'payment_event_not_found%' THEN
      RAISE;
    END IF;

    UPDATE public.payment_events
       SET status = 'failed',
           last_error = SQLERRM,
           attempts = attempts + 1,
           updated_at = now()
     WHERE id = p_event_id;

    RETURN jsonb_build_object(
      'status', 'failed',
      'error', SQLERRM,
      'event_id', p_event_id
    );
END;
$_$;

CREATE FUNCTION public.audit_setting_change() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
 INSERT INTO public.app_settings_history(key,old_value,new_value,version,changed_by,reason,rolled_back_from)
 VALUES(NEW.key,OLD.value,NEW.value,NEW.version,auth.uid(),COALESCE(NULLIF(current_setting('eatae.change_reason',true),''),'service maintenance'),NULLIF(current_setting('eatae.rollback_from',true),'')::bigint);
 RETURN NEW;
END $$;

CREATE FUNCTION public.auth_email_status(p_email text) RETURNS TABLE(status text, provider text)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $_$
DECLARE
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_user_id uuid;
  v_confirmed timestamptz;
  v_has_email boolean;
  v_has_google boolean;
  v_has_other boolean;
BEGIN
  IF length(v_email) < 5 OR length(v_email) > 254
     OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RAISE EXCEPTION 'invalid_email' USING ERRCODE = '22023';
  END IF;

  SELECT u.id, u.email_confirmed_at INTO v_user_id, v_confirmed
  FROM auth.users u
  WHERE lower(u.email) = v_email
    AND u.deleted_at IS NULL
    AND coalesce(u.is_anonymous, false) = false
  ORDER BY u.created_at
  LIMIT 1;

  IF v_user_id IS NULL THEN
    RETURN QUERY SELECT 'not_registered'::text, NULL::text;
    RETURN;
  END IF;

  SELECT coalesce(bool_or(i.provider = 'email'), false),
         coalesce(bool_or(i.provider = 'google'), false),
         coalesce(bool_or(i.provider NOT IN ('email', 'google')), false)
  INTO v_has_email, v_has_google, v_has_other
  FROM auth.identities i
  WHERE i.user_id = v_user_id;

  -- Password accounts (or identity-less accounts) report confirmation state.
  IF v_has_email OR NOT (v_has_google OR v_has_other) THEN
    RETURN QUERY SELECT CASE WHEN v_confirmed IS NULL THEN 'unconfirmed' ELSE 'registered' END::text,
                        NULL::text;
    RETURN;
  END IF;

  RETURN QUERY SELECT 'registered'::text,
                      CASE WHEN v_has_google THEN 'google' ELSE 'other' END::text;
END;
$_$;

CREATE FUNCTION public.begin_generation_request(p_user uuid, p_request uuid, p_input_hash text, p_provenance jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE r public.generation_requests; q record; limited record; inserted integer;
BEGIN
 IF p_user IS NULL OR p_request IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE='42501'; END IF;
 IF length(p_input_hash)<>64 OR jsonb_typeof(p_provenance)<>'object' THEN RAISE EXCEPTION 'invalid_generation_request'; END IF;
 PERFORM public.ensure_account_rows_for(p_user);
 INSERT INTO public.generation_requests(user_id,request_id,input_hash,provenance) VALUES(p_user,p_request,p_input_hash,p_provenance) ON CONFLICT(user_id,request_id) DO NOTHING;
 GET DIAGNOSTICS inserted=ROW_COUNT;
 SELECT * INTO r FROM public.generation_requests WHERE user_id=p_user AND request_id=p_request FOR UPDATE;
 IF r.input_hash<>p_input_hash THEN RETURN jsonb_build_object('state','conflict'); END IF;
 IF inserted=0 THEN
  IF r.status='pending' AND COALESCE(r.quota_charged_at,r.created_at)<now()-make_interval(mins=>public.generation_pending_expiry_minutes()) THEN
   PERFORM public.refund_generation_quota(p_user,p_request);
   UPDATE public.generation_requests SET status='failed',error_code='generation_abandoned',response_status=503,updated_at=now() WHERE user_id=p_user AND request_id=p_request RETURNING * INTO r;
  END IF;
  -- Refunded service/model failures are retryable under the same ID; every other state replays.
  IF r.status<>'failed' THEN
   RETURN jsonb_build_object('state',r.status,'menuId',r.menu_id,'error',r.error_code,'statusCode',r.response_status,'quota',r.quota_result);
  END IF;
 END IF;
 SELECT * INTO limited FROM public.check_rate_limit('user:'||p_user::text,600,8);
 IF NOT limited.allowed THEN
  IF inserted=1 THEN UPDATE public.generation_requests SET status='rejected',error_code='rate_limit_exceeded',response_status=429,updated_at=now() WHERE user_id=p_user AND request_id=p_request; END IF;
  RETURN jsonb_build_object('state','rejected','error','rate_limit_exceeded','statusCode',429);
 END IF;
 SELECT * INTO q FROM public.consume_usage_quota_for('menu',p_user);
 IF NOT q.allowed THEN
  IF inserted=1 THEN UPDATE public.generation_requests SET status='rejected',error_code='quota_exceeded',response_status=429,quota_result=to_jsonb(q),updated_at=now() WHERE user_id=p_user AND request_id=p_request; END IF;
  RETURN jsonb_build_object('state','rejected','error','quota_exceeded','statusCode',429,'quota',to_jsonb(q));
 END IF;
 UPDATE public.generation_requests SET status='pending',error_code=NULL,response_status=NULL,quota_counted=true,quota_charged_at=now(),quota_result=to_jsonb(q),updated_at=now() WHERE user_id=p_user AND request_id=p_request;
 RETURN jsonb_build_object('state','started');
END $$;

CREATE FUNCTION public.check_rate_limit(p_key text, p_window_seconds integer, p_max_count integer) RETURNS TABLE(allowed boolean, current_count integer, window_start timestamp with time zone)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_window_start timestamptz;
  v_count integer;
BEGIN
  v_window_start := to_timestamp(
    (EXTRACT(EPOCH FROM now())::bigint / p_window_seconds) * p_window_seconds
  );

  INSERT INTO public.rate_limit_windows AS rl (key, window_start, count)
  VALUES (p_key, v_window_start, 1)
  ON CONFLICT ON CONSTRAINT rate_limit_windows_key_window_start_key
  DO UPDATE SET count = rl.count + 1
  RETURNING rl.count INTO v_count;

  RETURN QUERY SELECT (v_count <= p_max_count), v_count, v_window_start;
END;
$$;

CREATE FUNCTION public.cleanup_expired_payment_contexts() RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  DELETE FROM public.payment_contexts WHERE expires_at < now();
$$;

CREATE FUNCTION public.cleanup_expired_rate_limit_windows() RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  DELETE FROM public.rate_limit_windows
  WHERE window_start < now() - interval '1 day';
$$;

CREATE FUNCTION public.cleanup_generation_requests() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE affected integer:=0; minutes integer; r record;
BEGIN
 minutes:=public.generation_pending_expiry_minutes();
 FOR r IN SELECT user_id,request_id FROM public.generation_requests WHERE status='pending' AND COALESCE(quota_charged_at,created_at)<now()-make_interval(mins=>minutes) FOR UPDATE SKIP LOCKED LOOP
  PERFORM public.refund_generation_quota(r.user_id,r.request_id);
  UPDATE public.generation_requests SET status='failed',error_code='generation_abandoned',response_status=503,updated_at=now() WHERE user_id=r.user_id AND request_id=r.request_id;
  affected:=affected+1;
 END LOOP;
 RETURN affected;
END $$;

CREATE FUNCTION public.clone_shared_menu(p_source uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE source public.saved_menus; new_id uuid; cap integer; short_limit integer; used integer; limited record; safe_input jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text||':clone',0));
 SELECT * INTO source FROM public.saved_menus WHERE id=p_source AND is_shared=true AND status='saved' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'shared_menu_not_found'; END IF;
 SELECT (value#>>'{}')::integer INTO cap FROM public.app_settings WHERE key='share.clone_daily_cap';
 SELECT (value#>>'{}')::integer INTO short_limit FROM public.app_settings WHERE key='share.clone_rate_limit';
 IF cap IS NULL OR short_limit IS NULL OR cap<0 OR short_limit<0 THEN RAISE EXCEPTION 'clone_settings_unavailable'; END IF;
 SELECT count(*) INTO used FROM public.menu_events WHERE user_id=auth.uid() AND event_type='menu_cloned' AND occurred_at>=date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
 IF used>=cap THEN RAISE EXCEPTION 'clone_daily_limit'; END IF;
 SELECT * INTO limited FROM public.check_rate_limit('clone:'||auth.uid()::text,600,short_limit);
 IF NOT limited.allowed THEN RAISE EXCEPTION 'clone_rate_limit'; END IF;
 -- A clone owns its recipes, not its source owner's private generation context.
 safe_input:=jsonb_build_object('location',source.location,'date',source.dining_date,'persons',source.diners,'currency',source.currency,'language',COALESCE(source.input_data->>'language','en'),'budget',0,'devices',jsonb_build_array(),'specialIngredient','');
 INSERT INTO public.saved_menus(user_id,menu_name,carte_blanche_phrase,carte_blanche_symbol,dining_date,diners,location,budget,currency,menu_data,input_data,status,source_menu_id,is_shared)
 VALUES(auth.uid(),source.menu_name,source.carte_blanche_phrase,source.carte_blanche_symbol,source.dining_date,source.diners,source.location,0,source.currency,source.menu_data,safe_input,'saved',source.id,false) RETURNING id INTO new_id;
 INSERT INTO public.menu_recipes(menu_id,dish_index,recipe) SELECT new_id,dish_index,recipe FROM public.menu_recipes WHERE menu_id=source.id;
 PERFORM public.emit_menu_event('menu_cloned',auth.uid(),new_id,'{}'::jsonb,'phase2');
 RETURN new_id;
END $$;

CREATE FUNCTION public.consume_export_cleanup_code(p_code text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $_$
DECLARE
  v_rows integer;
BEGIN
  DELETE FROM public.export_cleanup_codes WHERE expires_at <= now();
  IF p_code IS NULL OR p_code !~ '^[0-9a-f]{64}$' THEN
    RETURN false;
  END IF;
  -- Atomic single use: the matching row is deleted; a concurrent replay finds nothing.
  DELETE FROM public.export_cleanup_codes
  WHERE code_hash = pg_catalog.sha256(pg_catalog.convert_to(p_code, 'UTF8'))
    AND expires_at > now();
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows = 1;
END
$_$;

CREATE FUNCTION public.consume_usage_quota(p_kind text) RETURNS TABLE(allowed boolean, used integer, quota integer, tier text)
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$ SELECT * FROM public.consume_usage_quota_for(p_kind,auth.uid()); $$;

CREATE FUNCTION public.consume_usage_quota_for(p_kind text, p_user uuid) RETURNS TABLE(allowed boolean, used integer, quota integer, tier text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_tier public.subscription_tier;
  v_week date;
  v_limit integer;
  v_used integer;
  v_enabled boolean;
BEGIN
  IF p_user IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_kind NOT IN ('menu', 'pdf') THEN
    RAISE EXCEPTION 'Invalid quota kind';
  END IF;

  SELECT (value#>>'{}')::boolean INTO v_enabled
  FROM public.app_settings
  WHERE key = 'offers.subscription.enabled';
  IF v_enabled IS NULL THEN
    RAISE EXCEPTION 'quota_settings_unavailable';
  END IF;

  SELECT e.tier::public.subscription_tier
  INTO v_tier
  FROM public.entitlements e
  WHERE e.user_id = p_user
    AND e.type = 'subscription'
    AND e.status = 'active'
    AND (e.ends_at IS NULL OR e.ends_at > now())
  ORDER BY e.updated_at DESC
  LIMIT 1;

  IF NOT v_enabled OR v_tier IS NULL THEN
    v_tier := 'free';
  END IF;

  SELECT CASE WHEN p_kind = 'menu' THEN t.weekly_menu_limit ELSE t.weekly_pdf_limit END
  INTO v_limit
  FROM public.get_tier_limits(v_tier) t;

  v_week := date_trunc('week', now() AT TIME ZONE 'UTC')::date;
  INSERT INTO public.usage_counters(user_id) VALUES (p_user) ON CONFLICT (user_id) DO NOTHING;

  UPDATE public.usage_counters uc
  SET weekly_menus = 0,
      weekly_pdfs = 0,
      week_start_date = v_week,
      updated_at = now()
  WHERE uc.user_id = p_user
    AND uc.week_start_date IS DISTINCT FROM v_week;

  UPDATE public.usage_counters uc
  SET weekly_menus = uc.weekly_menus + CASE WHEN p_kind = 'menu' THEN 1 ELSE 0 END,
      weekly_pdfs = uc.weekly_pdfs + CASE WHEN p_kind = 'pdf' THEN 1 ELSE 0 END,
      updated_at = now()
  WHERE uc.user_id = p_user
    AND CASE WHEN p_kind = 'menu' THEN uc.weekly_menus ELSE uc.weekly_pdfs END < v_limit
  RETURNING CASE WHEN p_kind = 'menu' THEN uc.weekly_menus ELSE uc.weekly_pdfs END INTO v_used;

  IF v_used IS NULL THEN
    SELECT CASE WHEN p_kind = 'menu' THEN uc.weekly_menus ELSE uc.weekly_pdfs END
    INTO v_used
    FROM public.usage_counters uc
    WHERE uc.user_id = p_user;
    RETURN QUERY SELECT false, COALESCE(v_used, 0), v_limit, v_tier::text;
  ELSE
    RETURN QUERY SELECT true, v_used, v_limit, v_tier::text;
  END IF;
END $$;

CREATE FUNCTION public.delete_payment_records_for(p_user_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'user_id_required' USING ERRCODE = '22023';
  END IF;

  -- 1. Refuse deletion if active paid subscription time is live
  IF EXISTS (
    SELECT 1 FROM public.entitlements
     WHERE user_id = p_user_id
       AND type = 'subscription'
       AND status = 'active'
       AND (ends_at IS NULL OR ends_at > now())
  ) OR EXISTS (
    SELECT 1 FROM public.billing_subscriptions
     WHERE user_id = p_user_id
       AND status IN ('active', 'trialing')
       AND (current_period_end IS NULL OR current_period_end > now())
  ) THEN
    RAISE EXCEPTION 'active_paid_subscription_blocks_deletion' USING ERRCODE = 'P0001';
  END IF;

  -- 2. End any remaining active entitlements
  UPDATE public.entitlements
     SET status = 'ended',
         updated_at = now()
   WHERE user_id = p_user_id
     AND status = 'active';

  -- 3. Anonymize user reference on subscriptions; ledger payments are kept intact for accounting
  UPDATE public.billing_subscriptions
     SET user_id = NULL,
         updated_at = now()
   WHERE user_id = p_user_id;

  -- 4. Delete user provider customer mappings
  DELETE FROM public.payment_customers
   WHERE user_id = p_user_id;
END;
$$;

CREATE FUNCTION public.delete_refund_records_for(p_user uuid) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE v_count integer;
BEGIN
  IF p_user IS NULL THEN RAISE EXCEPTION 'invalid_user' USING ERRCODE = '22023'; END IF;
  DELETE FROM public.pdf_export_log WHERE user_id = p_user;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  DELETE FROM public.subscription_starts WHERE user_id = p_user;
  RETURN v_count;
END $$;

CREATE FUNCTION public.dismiss_subscription_end_notice(p_key text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501'; END IF;
  IF p_key IS NULL OR length(p_key) = 0 OR length(p_key) > 200 THEN
    RAISE EXCEPTION 'invalid key' USING ERRCODE = '22023';
  END IF;
  UPDATE public.profiles SET subscription_end_notice_dismissed = p_key WHERE user_id = v_uid;
  RETURN FOUND;
END;
$$;

CREATE FUNCTION public.emit_menu_event(p_event_type text, p_user_id uuid, p_menu_id uuid, p_props jsonb, p_app_version text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE result uuid;
BEGIN
 IF p_event_type NOT IN ('menu_generated','menu_generation_failed','pdf_exported','export_failed','export_overflow','share_created','menu_cloned','checkout_started','purchase_completed','subscription_started','subscription_canceled','refund_issued') THEN RAISE EXCEPTION 'invalid_server_event'; END IF;
 IF jsonb_typeof(p_props)<>'object' OR pg_column_size(p_props)>8192 THEN RAISE EXCEPTION 'invalid_event_props'; END IF;
 IF p_props - ARRAY['generator_version','model','settings_version','option_policy_version','input_hash','latency_ms','language','dish_count','reason_code','request_id','purchase_id','export_type','amount_cents','currency']<>'{}'::jsonb THEN RAISE EXCEPTION 'event_props_not_allowlisted'; END IF;
 INSERT INTO public.menu_events(event_type,user_id,menu_id,props,app_version,source) VALUES(p_event_type,p_user_id,p_menu_id,p_props,p_app_version,'server') RETURNING id INTO result;
 RETURN result;
END $$;

CREATE FUNCTION public.end_access_on_refund_insert() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  UPDATE public.subscriptions SET tier = 'free', status = 'canceled', billing_cycle = NULL,
    cancel_at_period_end = false, cancel_at = NULL, canceled_at = now(), current_period_end = NULL, updated_at = now()
  WHERE user_id = NEW.user_id AND stripe_subscription_id = NEW.stripe_subscription_id;
  RETURN NEW;
END $$;

CREATE FUNCTION public.enforce_saved_menu_limit() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$ BEGIN IF current_setting('eatae.restoring',true)='on' THEN RETURN NEW; END IF; RETURN NEW; END $$;

CREATE FUNCTION public.ensure_account_rows() RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE='42501'; END IF;
 PERFORM public.ensure_account_rows_for(auth.uid());
END $$;

CREATE FUNCTION public.ensure_account_rows_for(p_user uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE v_email text;
BEGIN
 IF p_user IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE='42501'; END IF;
 SELECT email INTO v_email FROM auth.users WHERE id=p_user;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown_user' USING ERRCODE='42501'; END IF;
 INSERT INTO public.profiles(user_id,email,display_name) VALUES(p_user,COALESCE(v_email,''),COALESCE(NULLIF(split_part(COALESCE(v_email,''),'@',1),''),'User')) ON CONFLICT(user_id) DO NOTHING;
 INSERT INTO public.usage_counters(user_id) VALUES(p_user) ON CONFLICT(user_id) DO NOTHING;
 INSERT INTO public.subscriptions(user_id,tier,status) VALUES(p_user,'free','active') ON CONFLICT(user_id) DO NOTHING;
END $$;

CREATE FUNCTION public.ensure_usage_counters_exist() RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  INSERT INTO public.usage_counters (user_id)
  VALUES (auth.uid())
  ON CONFLICT (user_id) DO NOTHING;
END;
$$;

CREATE FUNCTION public.expire_stale_pending_payments() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_expired_count integer := 0;
BEGIN
  WITH updated AS (
    UPDATE public.payments
       SET status = 'expired',
           updated_at = now()
     WHERE status = 'pending'
       AND created_at < (now() - interval '1 hour')
    RETURNING id
  )
  SELECT count(*) INTO v_expired_count FROM updated;

  RETURN v_expired_count;
END;
$$;

CREATE FUNCTION public.expire_stale_pending_purchases() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  RETURN 0;
END $$;

CREATE FUNCTION public.fail_generation_request(p_user uuid, p_request uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE r public.generation_requests;
BEGIN
 SELECT * INTO r FROM public.generation_requests WHERE user_id=p_user AND request_id=p_request FOR UPDATE;
 IF NOT FOUND OR r.status<>'pending' THEN RETURN; END IF;
 PERFORM public.refund_generation_quota(p_user,p_request);
 UPDATE public.generation_requests SET status='failed',error_code='generation_failed',response_status=503,updated_at=now() WHERE user_id=p_user AND request_id=p_request;
END $$;

CREATE FUNCTION public.finish_generation_request(p_user uuid, p_request uuid, p_input jsonb, p_overview jsonb, p_recipes jsonb, p_latency integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE r public.generation_requests; m public.saved_menus; recipe jsonb;
BEGIN
 SELECT * INTO r FROM public.generation_requests WHERE user_id=p_user AND request_id=p_request FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'generation_request_missing'; END IF;
 IF r.status='succeeded' THEN RETURN jsonb_build_object('id',r.menu_id); END IF;
 IF r.status<>'pending' OR NOT r.quota_counted THEN RAISE EXCEPTION 'generation_request_not_pending'; END IF;
 IF jsonb_typeof(p_overview)<>'object' OR jsonb_typeof(p_overview->'dishes')<>'array' OR jsonb_typeof(p_recipes)<>'array' OR jsonb_array_length(p_overview->'dishes')<>jsonb_array_length(p_recipes) THEN RAISE EXCEPTION 'invalid_menu_contract'; END IF;
 UPDATE public.generation_requests SET provenance=provenance||jsonb_build_object('latency_ms',p_latency),updated_at=now() WHERE user_id=p_user AND request_id=p_request;
 INSERT INTO public.saved_menus(user_id,generation_request_id,menu_name,carte_blanche_phrase,carte_blanche_symbol,dining_date,diners,location,budget,currency,menu_data,input_data,status)
 VALUES(p_user,p_request,COALESCE(NULLIF(p_overview#>>'{carteBlanche,phrase}',''),'Menu'),COALESCE(p_overview#>>'{carteBlanche,phrase}',''),p_overview#>>'{carteBlanche,symbol}',(p_input->>'date')::date,(p_input->>'persons')::integer,p_input->>'location',(p_input->>'budget')::numeric,p_input->>'currency',p_overview,p_input,'saved') RETURNING * INTO m;
 FOR recipe IN SELECT value FROM jsonb_array_elements(p_recipes) LOOP INSERT INTO public.menu_recipes(menu_id,dish_index,recipe) VALUES(m.id,(recipe->>'dish_index')::integer,recipe->'recipe'); END LOOP;
 UPDATE public.generation_requests SET status='succeeded',menu_id=m.id,updated_at=now() WHERE user_id=p_user AND request_id=p_request;
 RETURN jsonb_build_object('id',m.id,'menu_data',m.menu_data,'status',m.status);
END $$;

CREATE FUNCTION public.generation_pending_expiry_minutes() RETURNS integer
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE minutes integer;
BEGIN
 SELECT (value#>>'{}')::integer INTO minutes FROM public.app_settings WHERE key='generation.request_pending_expiry_minutes' AND value_type='int';
 IF minutes IS NULL OR minutes<1 OR minutes>60 THEN RAISE EXCEPTION 'generation_settings_unavailable'; END IF;
 RETURN minutes;
END $$;

CREATE FUNCTION public.get_effective_limits() RETURNS TABLE(weekly_menu_limit integer, weekly_pdf_limit integer, saved_menu_limit integer, can_view_full_recipes boolean, pdf_watermarked boolean)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_tier public.subscription_tier;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;

  SELECT e.tier::public.subscription_tier
  INTO v_tier
  FROM public.entitlements e
  WHERE e.user_id = auth.uid()
    AND e.type = 'subscription'
    AND e.status = 'active'
    AND (e.ends_at IS NULL OR e.ends_at > now())
  ORDER BY e.updated_at DESC
  LIMIT 1;

  RETURN QUERY SELECT * FROM public.get_tier_limits(COALESCE(v_tier, 'free'));
END $$;

CREATE FUNCTION public.get_public_catalog(p_currency text DEFAULT 'USD'::text, p_livemode boolean DEFAULT false) RETURNS TABLE(product_key text, cycle text, amount_cents integer, currency text, presentation_type text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT DISTINCT ON (cp.product_key, cp.cycle)
    cp.product_key,
    cp.cycle,
    cp.amount_cents,
    cp.currency,
    CASE
      WHEN pr.provider = 'paddle' THEN 'overlay'
      ELSE 'stripe_hosted'
    END AS presentation_type
  FROM public.catalog_prices cp
  JOIN public.payment_routes pr
    ON (pr.currency = cp.currency OR pr.currency = 'any')
   AND (pr.kind = split_part(cp.product_key, '.', 1) OR pr.kind = 'any')
   AND pr.enabled = true
  JOIN public.payment_providers pp
    ON pp.provider = pr.provider
   AND pp.provider = cp.provider
   AND pp.enabled = true
   AND pp.retired = false
  WHERE cp.currency = COALESCE(p_currency, 'USD')
    AND cp.livemode = COALESCE(p_livemode, false)
    AND cp.active = true
  ORDER BY cp.product_key, cp.cycle, pr.priority ASC;
$$;

CREATE FUNCTION public.get_shared_menu(p_menu_id uuid) RETURNS TABLE(id uuid, menu_data jsonb, input_data jsonb, status text, carte_blanche_phrase text, carte_blanche_symbol text, location text, dining_date date, diners integer, budget numeric, currency text, menu_name text, created_at timestamp with time zone, updated_at timestamp with time zone, is_owner boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT
    sm.id,
    sm.menu_data,
    sm.input_data,
    sm.status::text,
    sm.carte_blanche_phrase,
    sm.carte_blanche_symbol,
    sm.location,
    sm.dining_date,
    sm.diners,
    sm.budget,
    sm.currency,
    sm.menu_name,
    sm.created_at,
    sm.updated_at,
    (auth.uid() IS NOT NULL AND sm.user_id = auth.uid()) AS is_owner
  FROM public.saved_menus sm
  WHERE sm.id = p_menu_id
    AND (
      sm.status = 'saved'
      OR (sm.status = 'draft' AND sm.user_id IS NOT NULL AND sm.user_id = auth.uid())
    )
  LIMIT 1;
$$;

CREATE FUNCTION public.get_shared_menu_for(p_menu_id uuid, p_viewer uuid DEFAULT NULL::uuid) RETURNS TABLE(id uuid, menu_data jsonb, input_data jsonb, status text, carte_blanche_phrase text, carte_blanche_symbol text, location text, dining_date date, diners integer, budget numeric, currency text, menu_name text, created_at timestamp with time zone, updated_at timestamp with time zone, is_owner boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
 SELECT sm.id,sm.menu_data,CASE WHEN sm.user_id=p_viewer THEN sm.input_data ELSE NULL END,sm.status::text,sm.carte_blanche_phrase,sm.carte_blanche_symbol,sm.location,sm.dining_date,sm.diners,CASE WHEN sm.user_id=p_viewer THEN sm.budget ELSE NULL END,sm.currency,sm.menu_name,sm.created_at,sm.updated_at,(p_viewer IS NOT NULL AND sm.user_id=p_viewer) FROM public.saved_menus sm WHERE sm.id=p_menu_id AND sm.status<>'deleted' AND ((p_viewer IS NOT NULL AND sm.user_id=p_viewer) OR (sm.is_shared AND sm.status='saved')) LIMIT 1;
$$;

CREATE FUNCTION public.get_stripe_billing_config() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
DECLARE result jsonb; valid_count integer;
BEGIN
 SELECT count(*)::integer,jsonb_object_agg(key,value) INTO valid_count,result
 FROM public.app_settings
 WHERE key IN (
  'subscription.home_chef.monthly_price_id','subscription.home_chef.annual_price_id',
  'subscription.home_chef.monthly_product_id','subscription.home_chef.annual_product_id',
  'subscription.pro_host.monthly_price_id','subscription.pro_host.annual_price_id',
  'subscription.pro_host.monthly_product_id','subscription.pro_host.annual_product_id'
 ) AND value_type='ref' AND jsonb_typeof(value)='string' AND
 CASE WHEN key LIKE '%price_id' THEN (value#>>'{}') ~ '^price_[A-Za-z0-9]+$' ELSE (value#>>'{}') ~ '^prod_[A-Za-z0-9]+$' END;
 IF valid_count<>8 THEN RAISE EXCEPTION 'stripe_settings_unavailable'; END IF;
 RETURN result;
END $_$;

CREATE FUNCTION public.get_tier_limits(p_tier public.subscription_tier) RETURNS TABLE(weekly_menu_limit integer, weekly_pdf_limit integer, saved_menu_limit integer, can_view_full_recipes boolean, pdf_watermarked boolean)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE enabled boolean; resolved text; menus integer; pdfs integer;
BEGIN
 SELECT (value#>>'{}')::boolean INTO enabled FROM public.app_settings WHERE key='offers.subscription.enabled';
 IF enabled IS NULL THEN RAISE EXCEPTION 'quota_settings_unavailable'; END IF;
 resolved:=CASE WHEN enabled THEN p_tier::text ELSE 'free' END;
 SELECT (value#>>'{}')::integer INTO menus FROM public.app_settings WHERE key='limits.'||resolved||'.weekly_menus';
 SELECT (value#>>'{}')::integer INTO pdfs FROM public.app_settings WHERE key='limits.'||resolved||'.weekly_pdfs';
 IF menus IS NULL OR pdfs IS NULL OR menus<0 OR pdfs<0 THEN RAISE EXCEPTION 'quota_settings_unavailable'; END IF;
 RETURN QUERY SELECT menus,pdfs,-1,(resolved<>'free'),false;
END $$;

CREATE FUNCTION public.guard_revoked_entitlement() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status = 'revoked' THEN
    IF NEW.revoked_at IS NULL THEN
      NEW.revoked_at := OLD.revoked_at;
    END IF;
    IF NEW.revoked_reason IS NULL THEN
      NEW.revoked_reason := OLD.revoked_reason;
    END IF;
    IF COALESCE(OLD.revoked_reason, '') IN ('refund', 'refunded', 'dispute', 'disputed', 'chargeback')
       AND NEW.status = 'active' THEN
      RAISE EXCEPTION 'revoked_entitlement_cannot_reactivate' USING ERRCODE = '55000';
    END IF;
  END IF;
  IF NEW.status = 'revoked' AND NEW.revoked_at IS NULL THEN
    NEW.revoked_at := now();
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.guard_subscription_refund_write() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM 1 FROM public.subscriptions WHERE user_id = NEW.user_id FOR UPDATE;
  ELSE
    IF NEW.user_id <> OLD.user_id OR NEW.stripe_subscription_id <> OLD.stripe_subscription_id OR NEW.charge_id <> OLD.charge_id THEN
      RAISE EXCEPTION 'refund_identity_immutable';
    END IF;
    IF NEW.amount_refunded_cents <= OLD.amount_refunded_cents THEN
      NEW.amount_refunded_cents := OLD.amount_refunded_cents;
      NEW.refund_id := OLD.refund_id;
      NEW.refunded_at := OLD.refunded_at;
      NEW.amount_paid_cents := OLD.amount_paid_cents;
      NEW.tier := COALESCE(OLD.tier, NEW.tier);
      NEW.billing_cycle := COALESCE(OLD.billing_cycle, NEW.billing_cycle);
      NEW.receipt_url := COALESCE(OLD.receipt_url, NEW.receipt_url);
    END IF;
    IF OLD.stripe_cancel_status = 'canceled' THEN
      NEW.stripe_cancel_status := 'canceled';
      NEW.stripe_cancel_error := NULL;
      NEW.stripe_canceled_at := OLD.stripe_canceled_at;
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.handle_new_user() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  INSERT INTO public.profiles (user_id, email, display_name, avatar_url)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NULLIF(split_part(NEW.email, '@', 1), ''), 'User'),
    COALESCE(NEW.raw_user_meta_data->>'avatar_url', NEW.raw_user_meta_data->>'picture')
  )
  ON CONFLICT (user_id) DO UPDATE
  SET avatar_url = COALESCE(
    profiles.avatar_url,
    EXCLUDED.avatar_url
  );
  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE WARNING 'Failed to create profile for user %: %', NEW.id, SQLERRM;
    RETURN NEW;
END;
$$;

CREATE FUNCTION public.handle_new_user_tier() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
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

CREATE FUNCTION public.has_role(check_role text) RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role = check_role
  )
$$;

CREATE FUNCTION public.ingest_payment_event(p_provider text, p_provider_event_id text, p_livemode boolean, p_raw jsonb, p_normalized jsonb DEFAULT NULL::jsonb) RETURNS TABLE(event_id uuid, is_new boolean, event_status text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_event_id uuid;
  v_status text;
  v_inserted boolean := false;
BEGIN
  IF p_provider IS NULL OR btrim(p_provider) = '' THEN
    RAISE EXCEPTION 'provider_required' USING ERRCODE = '22023';
  END IF;

  IF p_provider_event_id IS NULL OR btrim(p_provider_event_id) = '' THEN
    RAISE EXCEPTION 'provider_event_id_required' USING ERRCODE = '22023';
  END IF;

  -- Dedupe insert with ON CONFLICT DO NOTHING
  INSERT INTO public.payment_events (
    provider,
    livemode,
    provider_event_id,
    status,
    raw,
    normalized,
    raw_purge_after
  ) VALUES (
    p_provider,
    COALESCE(p_livemode, false),
    p_provider_event_id,
    'received',
    p_raw,
    COALESCE(p_normalized, '{}'::jsonb),
    now() + interval '90 days'
  )
  ON CONFLICT (provider, provider_event_id) DO NOTHING
  RETURNING id, status INTO v_event_id, v_status;

  IF FOUND THEN
    v_inserted := true;
  ELSE
    -- Row already exists: fetch existing row
    SELECT id, status INTO v_event_id, v_status
      FROM public.payment_events
     WHERE provider = p_provider
       AND provider_event_id = p_provider_event_id;
    v_inserted := false;
  END IF;

  RETURN QUERY SELECT v_event_id, v_inserted, v_status;
END;
$$;

CREATE FUNCTION public.issue_export_cleanup_code() RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
DECLARE
  v_code text := encode(extensions.gen_random_bytes(32), 'hex');
BEGIN
  DELETE FROM public.export_cleanup_codes WHERE expires_at <= now();
  INSERT INTO public.export_cleanup_codes (code_hash, expires_at)
  VALUES (pg_catalog.sha256(pg_catalog.convert_to(v_code, 'UTF8')), now() + interval '5 minutes');
  RETURN v_code;
END
$$;

CREATE FUNCTION public.log_pdf_export(p_user uuid, p_menu uuid, p_menu_pass boolean, p_export_key text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_subscription text;
BEGIN
  IF p_user IS NULL OR p_menu IS NULL OR p_menu_pass IS NULL OR p_export_key IS NULL THEN
    RAISE EXCEPTION 'invalid_export_log' USING ERRCODE = '22023';
  END IF;
  SELECT bs.provider_subscription_id
  INTO v_subscription
  FROM public.billing_subscriptions bs
  WHERE bs.user_id = p_user
    AND bs.tier IN ('home_chef', 'pro_host')
    AND bs.status IN ('active', 'trialing', 'past_due')
  ORDER BY COALESCE(bs.first_paid_at, bs.created_at) DESC
  LIMIT 1;

  INSERT INTO public.pdf_export_log (user_id, menu_id, menu_pass_at_export, subscription_id, export_key)
  VALUES (p_user, p_menu, p_menu_pass, v_subscription, p_export_key)
  ON CONFLICT (export_key) DO NOTHING;
  RETURN FOUND;
END $$;

CREATE FUNCTION public.menu_lifecycle_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF OLD.status = 'saved' AND NEW.status = 'deleted' THEN
    NEW.deleted_at := now();
    NEW.is_shared := false;
    NEW.purge_at := now() + CASE
      WHEN EXISTS (
        SELECT 1 FROM public.payments p
        WHERE p.menu_id = NEW.id AND p.kind = 'menu_pass' AND p.status = 'paid'
      ) OR EXISTS (
        SELECT 1 FROM public.entitlements e
        WHERE e.menu_id = NEW.id AND e.type = 'menu_pass' AND e.status = 'active'
      )
      THEN interval '30 days'
      ELSE interval '7 days'
    END;
  END IF;
  IF OLD.status = 'deleted' AND NEW.status = 'saved' THEN
    IF current_setting('eatae.restoring', true) IS DISTINCT FROM 'on' THEN
      RAISE EXCEPTION 'restore_requires_rpc' USING ERRCODE = '42501';
    END IF;
    NEW.deleted_at := NULL;
    NEW.purge_at := NULL;
    NEW.is_shared := false;
  END IF;
  IF NEW.status = 'deleted' THEN
    NEW.is_shared := false;
    IF NEW.menu_name IS DISTINCT FROM OLD.menu_name THEN
      RAISE EXCEPTION 'deleted_menu_cannot_be_renamed' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.my_refund_eligibility() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501'; END IF;
  RETURN public.refund_eligibility_for(auth.uid(), now());
END $$;

CREATE FUNCTION public.persist_generated_menu(p_user uuid, p_input jsonb, p_overview jsonb, p_recipes jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE m public.saved_menus; r jsonb;
BEGIN
 IF p_user IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_overview)<>'object' OR jsonb_typeof(p_overview->'dishes')<>'array' OR jsonb_typeof(p_recipes)<>'array' THEN RAISE EXCEPTION 'invalid_menu_contract'; END IF;
 IF jsonb_array_length(p_overview->'dishes')<>jsonb_array_length(p_recipes) THEN RAISE EXCEPTION 'recipe_count_mismatch'; END IF;
 INSERT INTO public.saved_menus(user_id,menu_name,carte_blanche_phrase,carte_blanche_symbol,dining_date,diners,location,budget,currency,menu_data,input_data,status)
 VALUES(p_user,COALESCE(NULLIF(p_overview#>>'{carteBlanche,phrase}',''),'Menu'),COALESCE(p_overview#>>'{carteBlanche,phrase}',''),p_overview#>>'{carteBlanche,symbol}',(p_input->>'date')::date,(p_input->>'persons')::integer,p_input->>'location',(p_input->>'budget')::numeric,p_input->>'currency',p_overview,p_input,'saved') RETURNING * INTO m;
 FOR r IN SELECT value FROM jsonb_array_elements(p_recipes) LOOP
 INSERT INTO public.menu_recipes(menu_id,dish_index,recipe) VALUES(m.id,(r->>'dish_index')::integer,r->'recipe'); END LOOP;
 RETURN jsonb_build_object('id',m.id,'menu_data',m.menu_data,'status',m.status);
END $$;

CREATE FUNCTION public.preserve_billing_subscription_start() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.first_paid_at IS NOT NULL AND NEW.first_paid_at IS DISTINCT FROM OLD.first_paid_at THEN
      RAISE EXCEPTION 'subscription_start_immutable' USING ERRCODE = '55000';
    END IF;
    IF OLD.first_cycle_end IS NOT NULL AND NEW.first_cycle_end IS DISTINCT FROM OLD.first_cycle_end THEN
      RAISE EXCEPTION 'subscription_start_immutable' USING ERRCODE = '55000';
    END IF;
  END IF;
  IF NEW.first_paid_at IS NOT NULL AND NEW.first_cycle_end IS NOT NULL AND NEW.first_cycle_end < NEW.first_paid_at THEN
    RAISE EXCEPTION 'invalid_subscription_cycle_window' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.preserve_menu_pass_refund_facts() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.refunded_amount_cents := GREATEST(OLD.refunded_amount_cents, NEW.refunded_amount_cents);
    NEW.refunded_at := GREATEST(OLD.refunded_at, NEW.refunded_at);
  END IF;
  IF NEW.refunded_amount_cents IS NOT NULL AND
     (NEW.refunded_amount_cents < 0 OR NEW.refunded_amount_cents > NEW.amount_cents) THEN
    RAISE EXCEPTION 'invalid_refunded_amount' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.preserve_payment_refund_and_context_facts() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    -- Preserve set-once paid_at and Menu Pass subscription context
    IF OLD.paid_at IS NOT NULL THEN
      NEW.paid_at := OLD.paid_at;
    END IF;
    IF OLD.had_active_subscription_at_purchase IS NOT NULL THEN
      NEW.had_active_subscription_at_purchase := OLD.had_active_subscription_at_purchase;
    END IF;
    -- Preserve monotonic cumulative refunded_amount_cents and latest refunded_at
    NEW.refunded_amount_cents := GREATEST(COALESCE(OLD.refunded_amount_cents, 0), COALESCE(NEW.refunded_amount_cents, 0));
    NEW.refunded_at := GREATEST(OLD.refunded_at, NEW.refunded_at);
    IF OLD.refund_id IS NOT NULL AND NEW.refund_id IS NULL THEN
      NEW.refund_id := OLD.refund_id;
    END IF;
    IF OLD.refund_reason IS NOT NULL AND NEW.refund_reason IS NULL THEN
      NEW.refund_reason := OLD.refund_reason;
    END IF;
  END IF;

  -- Stamp paid_at and Menu Pass subscription context when first becoming paid
  IF NEW.status = 'paid' AND NEW.paid_at IS NULL THEN
    NEW.paid_at := now();
  END IF;
  IF NEW.kind = 'menu_pass' AND NEW.status = 'paid' AND NEW.had_active_subscription_at_purchase IS NULL THEN
    NEW.had_active_subscription_at_purchase := EXISTS (
      SELECT 1 FROM public.entitlements e
       WHERE e.user_id = NEW.user_id
         AND e.type = 'subscription'
         AND e.status = 'active'
         AND e.tier IN ('home_chef', 'pro_host')
         AND (e.ends_at IS NULL OR e.ends_at > now())
    );
  END IF;

  IF NEW.refunded_amount_cents IS NOT NULL AND (
    NEW.refunded_amount_cents < 0 OR NEW.refunded_amount_cents > NEW.amount_cents
  ) THEN
    RAISE EXCEPTION 'invalid_refunded_amount' USING ERRCODE = '22023';
  END IF;

  RETURN NEW;
END;
$$;

CREATE FUNCTION public.prevent_paid_or_refunded_payment_delete() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF OLD.status IN ('paid', 'partially_refunded', 'refunded', 'disputed') OR COALESCE(OLD.refunded_amount_cents, 0) > 0 THEN
    RAISE EXCEPTION 'payment_ledger_row_retained' USING ERRCODE = '55000';
  END IF;
  RETURN OLD;
END;
$$;

CREATE FUNCTION public.prevent_refunded_billing_subscription_regrant() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NEW.provider_subscription_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.payments p
     WHERE p.provider = NEW.provider
       AND p.livemode = NEW.livemode
       AND p.provider_subscription_id = NEW.provider_subscription_id
       AND (p.status IN ('partially_refunded', 'refunded', 'disputed') OR p.refunded_amount_cents > 0)
  ) THEN
    NEW.status := 'canceled';
    NEW.cancel_at_period_end := false;
    NEW.cancel_at := NULL;
    NEW.current_period_end := NULL;
    NEW.canceled_at := COALESCE(NEW.canceled_at, now());
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.prevent_refunded_subscription_regrant() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NEW.stripe_subscription_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.subscription_refunds WHERE stripe_subscription_id = NEW.stripe_subscription_id AND user_id = NEW.user_id
  ) THEN
    NEW.tier := 'free'; NEW.status := 'canceled'; NEW.billing_cycle := NULL;
    NEW.cancel_at_period_end := false; NEW.cancel_at := NULL; NEW.current_period_end := NULL;
    NEW.canceled_at := COALESCE(NEW.canceled_at, now());
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.protect_menu_overview() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $_$
BEGIN
 IF jsonb_path_exists(NEW.menu_data,'$.**.recipe') OR jsonb_path_exists(NEW.menu_data,'$.**.ingredients') OR jsonb_path_exists(NEW.menu_data,'$.**.steps') OR jsonb_path_exists(NEW.menu_data,'$.**.tips') THEN RAISE EXCEPTION 'recipe_content_not_allowed_in_overview' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $_$;

CREATE FUNCTION public.protect_menu_provenance() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
 IF NEW.generation_meta IS DISTINCT FROM OLD.generation_meta THEN RAISE EXCEPTION 'generation_metadata_is_immutable' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION public.publish_option_policy(p_reason text, p_rollback bigint DEFAULT NULL::bigint) RETURNS bigint
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE result bigint; cap integer;
BEGIN
 SELECT (value#>>'{}')::integer INTO cap FROM public.app_settings WHERE key='options.free_max_preferences';
 IF cap IS NULL THEN RAISE EXCEPTION 'option_settings_unavailable'; END IF;
 INSERT INTO public.option_policy_versions(policy,catalog_snapshot,created_by,reason,rolled_back_from)
 SELECT jsonb_build_object('premiumIds',COALESCE(jsonb_agg(option_id ORDER BY option_id) FILTER (WHERE tier_required='subscription' AND status='active'),'[]'::jsonb),'freeMaxPrefs',cap,'retiredIds',COALESCE(jsonb_agg(option_id ORDER BY option_id) FILTER (WHERE status<>'active'),'[]'::jsonb)),COALESCE(jsonb_agg(to_jsonb(c) ORDER BY option_id),'[]'::jsonb),auth.uid(),p_reason,p_rollback FROM public.option_catalog c RETURNING version INTO result;
 RETURN result;
END $$;

CREATE FUNCTION public.purge_deleted_menus() RETURNS TABLE(purged_count bigint, ids uuid[])
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  WITH purged AS (
    DELETE FROM public.saved_menus m
    WHERE m.status = 'deleted'
      AND m.purge_at <= now()
      AND NOT EXISTS (
        SELECT 1 FROM public.payments p
        WHERE p.menu_id = m.id
          AND p.kind = 'menu_pass'
          AND p.status = 'pending'
          AND p.created_at >= now() - interval '48 hours'
      )
    RETURNING m.id
  )
  SELECT count(*), COALESCE(array_agg(id), '{}'::uuid[]) FROM purged;
$$;

CREATE FUNCTION public.purge_payment_event_payloads() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_purged_count integer := 0;
BEGIN
  WITH purged AS (
    UPDATE public.payment_events
       SET raw = NULL
     WHERE raw IS NOT NULL
       AND raw_purge_after <= now()
    RETURNING id
  )
  SELECT count(*) INTO v_purged_count FROM purged;

  RETURN v_purged_count;
END;
$$;

CREATE FUNCTION public.record_subscription_start(p_user uuid, p_subscription text, p_started_at timestamp with time zone, p_period_start timestamp with time zone, p_period_end timestamp with time zone) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE v_cycle_end timestamptz;
BEGIN
  IF p_user IS NULL OR p_subscription IS NULL OR btrim(p_subscription) = '' OR p_started_at IS NULL THEN
    RETURN false;
  END IF;
  -- Observed in its first period: the first renewal is the current period end.
  -- Observed later (missed events): the first cycle ended no later than the current period start.
  IF p_period_start IS NOT NULL AND p_period_end IS NOT NULL AND p_period_end > p_started_at
     AND abs(extract(epoch FROM p_period_start - p_started_at)) <= 3600 THEN
    v_cycle_end := p_period_end;
  ELSE
    v_cycle_end := GREATEST(p_started_at, COALESCE(p_period_start, p_started_at));
  END IF;
  INSERT INTO public.subscription_starts (stripe_subscription_id, user_id, first_paid_at, first_cycle_end)
  VALUES (p_subscription, p_user, p_started_at, v_cycle_end)
  ON CONFLICT (stripe_subscription_id) DO NOTHING;
  RETURN FOUND;
END $$;

CREATE FUNCTION public.refund_eligibility_for(p_user uuid, p_as_of timestamp with time zone) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  s public.billing_subscriptions%ROWTYPE;
  v_subscription jsonb := NULL;
  v_exports integer;
  v_in_first boolean;
  v_reason text;
  v_passes jsonb;
BEGIN
  IF p_user IS NULL OR p_as_of IS NULL THEN
    RAISE EXCEPTION 'invalid_refund_lookup' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO s
  FROM public.billing_subscriptions
  WHERE user_id = p_user
    AND first_paid_at IS NOT NULL
    AND first_paid_at <= p_as_of
  ORDER BY first_paid_at DESC
  LIMIT 1;

  IF FOUND THEN
    SELECT count(*)::integer INTO v_exports
    FROM public.pdf_export_log l
    WHERE l.user_id = p_user
      AND NOT l.menu_pass_at_export
      AND l.created_at >= s.first_paid_at
      AND l.created_at <= p_as_of
      AND (s.first_cycle_end IS NULL OR l.created_at < s.first_cycle_end);

    v_in_first := s.first_cycle_end IS NULL OR p_as_of < s.first_cycle_end;
    v_reason := CASE
      WHEN NOT v_in_first THEN 'renewal'
      WHEN p_as_of > s.first_paid_at + interval '30 days' THEN 'outside_30_days'
      WHEN v_exports > 0 THEN 'exports_used'
      ELSE 'eligible'
    END;

    v_subscription := jsonb_build_object(
      'subscriptionId', s.provider_subscription_id,
      'startedAt', s.first_paid_at,
      'firstCycleEnd', s.first_cycle_end,
      'daysSinceStart', floor(extract(epoch FROM p_as_of - s.first_paid_at) / 86400)::integer,
      'inFirstCycle', v_in_first,
      'exportsCounted', v_exports,
      'eligible', v_reason = 'eligible',
      'reason', v_reason
    );
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'purchaseId', q.id,
           'menuId', q.menu_id,
           'menuTitle', q.menu_title_snapshot,
           'status', q.status,
           'purchasedAt', q.purchased_at,
           'daysSincePurchase', floor(extract(epoch FROM p_as_of - q.purchased_at) / 86400)::integer,
           'boughtDuringSubscription', q.during,
           'exportedSincePurchase', q.exported,
           'eligible', q.reason = 'eligible',
           'reason', q.reason) ORDER BY q.purchased_at DESC), '[]'::jsonb)
    INTO v_passes
    FROM (
      SELECT r.*, CASE
          WHEN r.status <> 'paid' THEN r.status
          WHEN p_as_of > r.purchased_at + interval '30 days' THEN 'outside_30_days'
          WHEN r.during THEN 'eligible'
          WHEN r.exported IS NULL THEN 'menu_record_unavailable'
          WHEN r.exported THEN 'exported_since_purchase'
          ELSE 'eligible' END AS reason
      FROM (
        SELECT p.id, p.menu_id, p.menu_title_snapshot, p.status,
               COALESCE(p.paid_at, p.created_at) AS purchased_at,
               COALESCE(p.had_active_subscription_at_purchase, false) AS during,
               CASE WHEN p.menu_id IS NULL THEN NULL ELSE EXISTS (
                 SELECT 1 FROM public.pdf_export_log l
                 WHERE l.user_id = p_user
                   AND l.menu_id = p.menu_id
                   AND l.created_at >= COALESCE(p.paid_at, p.created_at)
                   AND l.created_at <= p_as_of) END AS exported
        FROM public.payments p
        WHERE p.user_id = p_user
          AND p.kind = 'menu_pass'
          AND p.status IN ('paid', 'refunded', 'disputed')
          AND COALESCE(p.paid_at, p.created_at) <= p_as_of
      ) r
    ) q;

  RETURN jsonb_build_object('asOf', p_as_of, 'subscription', v_subscription, 'menuPasses', v_passes);
END $$;

CREATE FUNCTION public.refund_generation_quota(p_user uuid, p_request uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE r public.generation_requests;
BEGIN
 SELECT * INTO r FROM public.generation_requests WHERE user_id=p_user AND request_id=p_request FOR UPDATE;
 IF NOT FOUND OR NOT r.quota_counted OR r.menu_id IS NOT NULL OR r.status='succeeded' THEN RETURN false; END IF;
 UPDATE public.usage_counters SET weekly_menus=greatest(weekly_menus-1,0),updated_at=now()
  WHERE user_id=p_user AND week_start_date=date_trunc('week',COALESCE(r.quota_charged_at,r.created_at) AT TIME ZONE 'UTC')::date;
 UPDATE public.generation_requests SET quota_counted=false,quota_charged_at=NULL,updated_at=now() WHERE user_id=p_user AND request_id=p_request;
 RETURN true;
END $$;

CREATE FUNCTION public.reject_audit_mutation() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$ BEGIN RAISE EXCEPTION 'audit_log_is_append_only' USING ERRCODE='42501'; END $$;

CREATE FUNCTION public.reject_menu_event_update() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$ BEGIN RAISE EXCEPTION 'events_are_append_only' USING ERRCODE='42501'; END $$;

CREATE FUNCTION public.reject_subscription_start_change() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  RAISE EXCEPTION 'subscription_start_immutable' USING ERRCODE = '55000';
END $$;

CREATE FUNCTION public.reset_weekly_counters_if_needed() RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  current_week date;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  current_week := date_trunc('week', (now() AT TIME ZONE 'UTC'))::date;
  UPDATE public.usage_counters
  SET weekly_menus = 0, weekly_pdfs = 0, week_start_date = current_week, updated_at = now()
  WHERE user_id = auth.uid() AND week_start_date != current_week;
END;
$$;

CREATE FUNCTION public.resolve_checkout_route(p_user_id uuid, p_kind text, p_cycle text DEFAULT NULL::text, p_region text DEFAULT 'any'::text, p_currency text DEFAULT 'USD'::text, p_livemode boolean DEFAULT false) RETURNS TABLE(provider text, product_key text, cycle text, amount_cents integer, currency text, provider_price_id text, provider_product_id text, presentation_type text)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_route record;
  v_catalog record;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'user_id_required' USING ERRCODE = '42501';
  END IF;

  IF p_kind NOT IN ('menu_pass', 'subscription.home_chef', 'subscription.pro_host') THEN
    RAISE EXCEPTION 'invalid_checkout_kind: %', p_kind USING ERRCODE = '22023';
  END IF;

  IF p_kind = 'menu_pass' THEN
    p_cycle := COALESCE(p_cycle, 'one_time');
    IF p_cycle <> 'one_time' THEN
      RAISE EXCEPTION 'invalid_cycle_for_menu_pass: %', p_cycle USING ERRCODE = '22023';
    END IF;
  ELSE
    IF p_cycle IS NULL OR p_cycle NOT IN ('monthly', 'annual') THEN
      RAISE EXCEPTION 'cycle_required' USING ERRCODE = '22023';
    END IF;
  END IF;

  -- Select highest priority enabled route where provider is enabled and not retired
  SELECT r.provider, r.kind, r.region, r.currency
    INTO v_route
    FROM public.payment_routes r
    JOIN public.payment_providers p ON p.provider = r.provider
   WHERE r.enabled = true
     AND p.enabled = true
     AND p.retired = false
     AND (r.kind = 'any' OR r.kind = CASE WHEN p_kind = 'menu_pass' THEN 'menu_pass' ELSE 'subscription' END)
     AND (r.region = 'any' OR lower(r.region) = lower(p_region))
     AND (r.currency = 'any' OR upper(r.currency) = upper(p_currency))
   ORDER BY r.priority ASC
   LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'no_payment_route_available' USING ERRCODE = 'P0002';
  END IF;

  -- Match active catalog price for this provider, product_key, cycle, livemode and currency
  SELECT c.provider, c.product_key, c.cycle, c.amount_cents, c.currency, c.provider_price_id, c.provider_product_id
    INTO v_catalog
    FROM public.catalog_prices c
   WHERE c.provider = v_route.provider
     AND c.product_key = p_kind
     AND c.cycle = p_cycle
     AND c.livemode = p_livemode
     AND upper(c.currency) = upper(p_currency)
     AND c.active = true
   ORDER BY c.created_at DESC
   LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'no_active_catalog_price: % / % / %', v_route.provider, p_kind, p_cycle USING ERRCODE = 'P0002';
  END IF;

  RETURN QUERY SELECT
    v_catalog.provider,
    v_catalog.product_key,
    v_catalog.cycle,
    v_catalog.amount_cents,
    v_catalog.currency,
    v_catalog.provider_price_id,
    v_catalog.provider_product_id,
    CASE WHEN v_catalog.provider = 'paddle' THEN 'overlay' ELSE 'redirect' END;
END;
$$;

CREATE FUNCTION public.restore_saved_menu(p_menu uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  m public.saved_menus;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO m FROM public.saved_menus WHERE id = p_menu AND user_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'menu_not_found' USING ERRCODE = '42501';
  END IF;
  IF m.status = 'saved' THEN
    RETURN jsonb_build_object('state', 'already_saved');
  END IF;
  IF NOT (
    EXISTS (
      SELECT 1 FROM public.payments p
      WHERE p.menu_id = m.id AND p.user_id = auth.uid() AND p.kind = 'menu_pass' AND p.status = 'paid'
    ) OR EXISTS (
      SELECT 1 FROM public.entitlements e
      WHERE e.menu_id = m.id AND e.user_id = auth.uid() AND e.type = 'menu_pass' AND e.status = 'active'
    )
  ) THEN
    RAISE EXCEPTION 'restore_not_paid' USING ERRCODE = '42501';
  END IF;
  IF (m.purge_at > now()) IS NOT TRUE THEN
    RAISE EXCEPTION 'restore_expired' USING ERRCODE = '42501';
  END IF;
  PERFORM set_config('eatae.restoring', 'on', true);
  UPDATE public.saved_menus SET status = 'saved' WHERE id = m.id AND user_id = auth.uid();
  PERFORM set_config('eatae.restoring', 'off', true);
  RETURN jsonb_build_object('state', 'restored', 'id', m.id);
END $$;

CREATE FUNCTION public.retry_failed_payment_events() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_retried_count integer := 0;
BEGIN
  -- 1. Mark events dead if they have reached or exceeded 10 attempts
  UPDATE public.payment_events
     SET status = 'dead',
         updated_at = now()
   WHERE status = 'failed'
     AND attempts >= 10;

  -- 2. Reset failed events below 10 attempts back to received for re-processing
  WITH retried AS (
    UPDATE public.payment_events
       SET status = 'received',
           updated_at = now()
     WHERE status = 'failed'
       AND attempts < 10
    RETURNING id
  )
  SELECT count(*) INTO v_retried_count FROM retried;

  RETURN v_retried_count;
END;
$$;

CREATE FUNCTION public.rollback_option_policy(p_version bigint, p_expected_version bigint, p_reason text) RETURNS bigint
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE snap jsonb; entry jsonb; current_version bigint; cap integer; s public.app_settings;
BEGIN
 IF NOT public.has_role('admin') THEN RAISE EXCEPTION 'admin_required' USING ERRCODE='42501'; END IF;
 IF length(trim(COALESCE(p_reason,'')))<3 THEN RAISE EXCEPTION 'change_reason_required'; END IF;
 PERFORM pg_advisory_xact_lock(7061001);
 SELECT max(version) INTO current_version FROM public.option_policy_versions;
 IF current_version IS DISTINCT FROM p_expected_version THEN RAISE EXCEPTION 'option_version_conflict' USING ERRCODE='PT409'; END IF;
 SELECT catalog_snapshot,(policy->>'freeMaxPrefs')::integer INTO snap,cap FROM public.option_policy_versions WHERE version=p_version;
 IF snap IS NULL THEN RAISE EXCEPTION 'unknown_policy_version'; END IF;
 IF (SELECT array_agg(option_id ORDER BY option_id) FROM public.option_catalog) IS DISTINCT FROM (SELECT array_agg(x->>'option_id' ORDER BY x->>'option_id') FROM jsonb_array_elements(snap) x) THEN RAISE EXCEPTION 'incompatible_catalog_snapshot'; END IF;
 SELECT * INTO s FROM public.app_settings WHERE key='options.free_max_preferences' FOR UPDATE;
 IF NOT FOUND OR COALESCE((s.constraints->>'read_only')::boolean,false) THEN RAISE EXCEPTION 'option_settings_unavailable'; END IF;
 PERFORM public.validate_setting_value(s.value_type,to_jsonb(cap),s.constraints);
 FOR entry IN SELECT * FROM jsonb_array_elements(snap) LOOP
  UPDATE public.option_catalog SET tier_required=entry->>'tier_required',status=entry->>'status',updated_by=auth.uid(),updated_at=now() WHERE option_id=entry->>'option_id';
 END LOOP;
 PERFORM set_config('eatae.change_reason',p_reason,true);
 PERFORM set_config('eatae.rollback_from','',true);
 UPDATE public.app_settings SET value=to_jsonb(cap),version=version+1,updated_by=auth.uid(),updated_at=now() WHERE key=s.key AND value<>to_jsonb(cap);
 RETURN public.publish_option_policy(p_reason,p_version);
END $$;



SET default_tablespace = '';

SET default_table_access_method = heap;

CREATE FUNCTION public.rollback_setting(p_history_id bigint, p_expected_version integer, p_reason text) RETURNS public.app_settings
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE h public.app_settings_history;
BEGIN
 IF NOT public.has_role('admin') THEN RAISE EXCEPTION 'admin_required' USING ERRCODE='42501'; END IF;
 SELECT * INTO h FROM public.app_settings_history WHERE id=p_history_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown_history'; END IF;
 RETURN public.update_setting(h.key,h.old_value,p_expected_version,p_reason,false,h.id);
END $$;

CREATE FUNCTION public.set_menu_shared(p_menu uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'authentication_required' USING ERRCODE='42501'; END IF;
 UPDATE public.saved_menus SET is_shared=true WHERE id=p_menu AND user_id=auth.uid() AND status<>'deleted';
 IF NOT FOUND THEN RAISE EXCEPTION 'menu_not_found' USING ERRCODE='42501'; END IF;
 RETURN true;
END $$;

CREATE FUNCTION public.set_menu_unshared(p_menu uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;

  UPDATE public.saved_menus
  SET is_shared = false
  WHERE id = p_menu
    AND user_id = auth.uid()
    AND status = 'saved';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'menu_not_found' USING ERRCODE = '42501';
  END IF;

  RETURN true;
END $$;

CREATE FUNCTION public.shorten_deleted_menu_retention() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
 IF NEW.status IN ('refunded','disputed') AND NEW.status IS DISTINCT FROM OLD.status AND NEW.menu_id IS NOT NULL THEN
  UPDATE public.saved_menus m
  SET purge_at=LEAST(m.purge_at,m.deleted_at+interval '7 days')
  WHERE m.id=NEW.menu_id AND m.status='deleted' AND m.deleted_at IS NOT NULL
   AND m.purge_at>m.deleted_at+interval '7 days'
   AND NOT EXISTS(SELECT 1 FROM public.menu_purchases p WHERE p.menu_id=m.id AND p.status='paid');
 END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION public.shorten_deleted_menu_retention_on_payment() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NEW.kind = 'menu_pass'
     AND NEW.status IN ('refunded', 'disputed')
     AND NEW.status IS DISTINCT FROM OLD.status
     AND NEW.menu_id IS NOT NULL THEN
    UPDATE public.saved_menus m
       SET purge_at = LEAST(m.purge_at, m.deleted_at + interval '7 days')
     WHERE m.id = NEW.menu_id
       AND m.status = 'deleted'
       AND m.deleted_at IS NOT NULL
       AND m.purge_at > m.deleted_at + interval '7 days'
       AND NOT EXISTS (
         SELECT 1 FROM public.payments p
          WHERE p.menu_id = m.id
            AND p.kind = 'menu_pass'
            AND p.status = 'paid'
       );
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.stamp_menu_foundation() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE settings_hash text; policy_version bigint; boundary jsonb;
BEGIN
 SELECT md5(string_agg(key||':'||version::text,',' ORDER BY key)) INTO settings_hash FROM public.app_settings;
 SELECT max(version) INTO policy_version FROM public.option_policy_versions;
 IF NEW.generation_request_id IS NOT NULL THEN
 SELECT provenance INTO boundary FROM public.generation_requests WHERE user_id=NEW.user_id AND request_id=NEW.generation_request_id AND status='pending' AND quota_counted;
 IF boundary IS NULL THEN RAISE EXCEPTION 'generation_provenance_missing'; END IF;
 END IF;
 NEW.generation_meta:=jsonb_build_object('generator_version',NULL,'model',NULL,'settings_version',NULL,'option_policy_version',NULL,'input_hash',md5(NEW.input_data::text),'language',NEW.input_data->>'language','latency_ms',NULL,'stamp_source','persistence','persistence_settings_version',settings_hash,'persistence_option_policy_version',policy_version)||COALESCE(boundary,'{}'::jsonb);
 IF boundary IS NOT NULL THEN NEW.generation_meta:=NEW.generation_meta||jsonb_build_object('stamp_source','generation'); END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION public.stamp_menu_pass_purchase_context() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.purchased_at IS NOT NULL THEN
    NEW.purchased_at := OLD.purchased_at;
    NEW.had_active_subscription_at_purchase := OLD.had_active_subscription_at_purchase;
    RETURN NEW;
  END IF;
  IF NEW.status = 'paid' AND NEW.purchased_at IS NULL THEN
    NEW.purchased_at := now();
    NEW.had_active_subscription_at_purchase := EXISTS (
      SELECT 1 FROM public.subscriptions s
       WHERE s.user_id = NEW.user_id
         AND s.tier IN ('home_chef', 'pro_host')
         AND s.status = 'active'
         AND (s.current_period_end IS NULL OR s.current_period_end > now()));
  ELSIF NEW.purchased_at IS NOT NULL AND NEW.had_active_subscription_at_purchase IS NULL THEN
    NEW.had_active_subscription_at_purchase := false;
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.sync_saved_menu_counter() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_user uuid;
BEGIN
  FOREACH v_user IN ARRAY ARRAY[
    CASE WHEN TG_OP <> 'INSERT' THEN OLD.user_id END,
    CASE WHEN TG_OP <> 'DELETE' THEN NEW.user_id END
  ]
  LOOP
    IF v_user IS NULL THEN
      CONTINUE;
    END IF;

    INSERT INTO public.usage_counters (user_id) VALUES (v_user)
    ON CONFLICT (user_id) DO NOTHING;

    UPDATE public.usage_counters uc
    SET total_saved_menus = (
          SELECT count(*) FROM public.saved_menus m
          WHERE m.user_id = v_user AND m.status = 'saved'
        ),
        updated_at = now()
    WHERE uc.user_id = v_user;
  END LOOP;

  RETURN NULL;
END;
$$;

CREATE FUNCTION public.sync_subscription_price(p_tier text, p_cycle text, p_new_price_cents integer, p_new_price_id text, p_reason text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
DECLARE v_price_key text; v_cents_key text;
BEGIN
 IF p_tier NOT IN ('home_chef','pro_host') THEN RAISE EXCEPTION 'invalid_tier' USING ERRCODE='22023'; END IF;
 IF p_cycle NOT IN ('monthly','annual') THEN RAISE EXCEPTION 'invalid_billing_cycle' USING ERRCODE='22023'; END IF;
 IF p_new_price_cents IS NULL OR p_new_price_cents < 1 OR p_new_price_cents > 100000 THEN RAISE EXCEPTION 'invalid_price_cents' USING ERRCODE='22023'; END IF;
 IF p_new_price_id IS NULL OR p_new_price_id !~ '^price_[A-Za-z0-9]+$' THEN RAISE EXCEPTION 'invalid_price_id' USING ERRCODE='22023'; END IF;
 IF length(trim(COALESCE(p_reason,''))) < 3 THEN RAISE EXCEPTION 'change_reason_required'; END IF;
 v_price_key := 'subscription.'||p_tier||'.'||p_cycle||'_price_id';
 v_cents_key := 'subscription.'||p_tier||'.'||p_cycle||'_price_cents';
 PERFORM pg_advisory_xact_lock(7061001);
 IF (SELECT count(*) FROM public.app_settings WHERE key IN (v_price_key, v_cents_key)) <> 2 THEN
  RAISE EXCEPTION 'unknown_setting';
 END IF;
 PERFORM 1 FROM public.app_settings WHERE key IN (v_price_key, v_cents_key) FOR UPDATE;
 PERFORM set_config('eatae.change_reason', p_reason, true);
 PERFORM set_config('eatae.rollback_from', '', true);
 PERFORM set_config('eatae.guided_sync_keys', v_price_key||','||v_cents_key, true);
 UPDATE public.app_settings SET value=to_jsonb(p_new_price_id), version=version+1, updated_at=now()
  WHERE key=v_price_key AND value IS DISTINCT FROM to_jsonb(p_new_price_id);
 UPDATE public.app_settings SET value=to_jsonb(p_new_price_cents), version=version+1, updated_at=now()
  WHERE key=v_cents_key AND value IS DISTINCT FROM to_jsonb(p_new_price_cents);
 PERFORM set_config('eatae.guided_sync_keys', '', true);
 RETURN jsonb_build_object('priceId', p_new_price_id, 'priceCents', p_new_price_cents);
END $_$;

CREATE FUNCTION public.update_option(p_option_id text, p_tier text, p_status text, p_expected_version bigint, p_reason text) RETURNS bigint
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE current_version bigint;
BEGIN
 IF NOT public.has_role('admin') THEN RAISE EXCEPTION 'admin_required' USING ERRCODE='42501'; END IF;
 IF length(trim(COALESCE(p_reason,'')))<3 THEN RAISE EXCEPTION 'change_reason_required'; END IF;
 IF p_tier IS NULL OR p_tier NOT IN ('free','subscription') OR p_status IS NULL OR p_status NOT IN ('active','hidden','retired') THEN RAISE EXCEPTION 'invalid_option_values'; END IF;
 PERFORM pg_advisory_xact_lock(7061001);
 SELECT max(version) INTO current_version FROM public.option_policy_versions;
 IF current_version IS DISTINCT FROM p_expected_version THEN RAISE EXCEPTION 'option_version_conflict' USING ERRCODE='PT409'; END IF;
 UPDATE public.option_catalog SET tier_required=p_tier,status=p_status,updated_by=auth.uid(),updated_at=now() WHERE option_id=p_option_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown_option'; END IF;
 RETURN public.publish_option_policy(p_reason);
END $$;

CREATE FUNCTION public.update_setting(p_key text, p_new_value jsonb, p_expected_version integer, p_reason text, p_override_subscribers boolean DEFAULT false, p_rollback_from bigint DEFAULT NULL::bigint) RETURNS public.app_settings
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  s public.app_settings;
  other_key text;
  other_value jsonb;
  subscriber_count integer;
BEGIN
  IF NOT public.has_role('admin') THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501';
  END IF;
  IF length(trim(COALESCE(p_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'change_reason_required';
  END IF;
  PERFORM pg_advisory_xact_lock(7061001);
  SELECT * INTO s FROM public.app_settings WHERE key = p_key FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'unknown_setting';
  END IF;
  IF s.version IS DISTINCT FROM p_expected_version THEN
    RAISE EXCEPTION 'setting_version_conflict' USING ERRCODE = 'PT409';
  END IF;
  IF COALESCE((s.constraints->>'read_only')::boolean, false) THEN
    RAISE EXCEPTION 'guided_or_readonly_setting';
  END IF;
  IF p_rollback_from IS NOT NULL THEN
    IF s.audit_only THEN
      RAISE EXCEPTION 'audit_only_no_rollback';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.app_settings_history
      WHERE id = p_rollback_from AND key = p_key AND old_value = p_new_value
    ) THEN
      RAISE EXCEPTION 'invalid_rollback';
    END IF;
  END IF;
  PERFORM public.validate_setting_value(s.value_type, p_new_value, s.constraints);
  IF p_key IN ('offers.menu_pass.enabled', 'offers.subscription.enabled') AND p_new_value = 'false'::jsonb THEN
    other_key := CASE
      WHEN p_key = 'offers.menu_pass.enabled' THEN 'offers.subscription.enabled'
      ELSE 'offers.menu_pass.enabled'
    END;
    SELECT value INTO other_value FROM public.app_settings WHERE key = other_key;
    IF other_value IS DISTINCT FROM 'true'::jsonb THEN
      RAISE EXCEPTION 'at_least_one_offer_required';
    END IF;
    IF p_key = 'offers.subscription.enabled' THEN
      SELECT count(*)::integer INTO subscriber_count
      FROM public.entitlements e
      WHERE e.type = 'subscription'
        AND e.status = 'active'
        AND (e.ends_at IS NULL OR e.ends_at > now())
        AND COALESCE(e.tier, 'free') <> 'free';
      IF subscriber_count > 0 AND NOT COALESCE(p_override_subscribers, false) THEN
        RAISE EXCEPTION 'active_subscribers_require_override: %', subscriber_count;
      END IF;
    END IF;
  END IF;
  PERFORM set_config('eatae.change_reason', p_reason, true);
  PERFORM set_config('eatae.rollback_from', COALESCE(p_rollback_from::text, ''), true);
  UPDATE public.app_settings
  SET value = p_new_value,
      version = version + 1,
      updated_by = auth.uid(),
      updated_at = now()
  WHERE key = p_key
  RETURNING * INTO s;
  IF p_key = 'options.free_max_preferences' THEN
    PERFORM public.publish_option_policy(p_reason);
  END IF;
  RETURN s;
END $$;

CREATE FUNCTION public.update_updated_at_column() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.use_pdf_export_for(p_user uuid, p_menu uuid, p_menu_pass boolean, p_export_key text, p_consume boolean) RETURNS TABLE(allowed boolean, used integer, quota integer, tier text, logged boolean)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_allowed boolean := true;
  v_used integer;
  v_quota integer;
  v_tier text;
BEGIN
  IF p_user IS NULL OR p_menu IS NULL OR p_menu_pass IS NULL OR p_export_key IS NULL OR p_consume IS NULL THEN
    RAISE EXCEPTION 'invalid_export_use' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.pdf_export_log l WHERE l.export_key = p_export_key AND l.user_id = p_user) THEN
    SELECT uc.weekly_pdfs INTO v_used FROM public.usage_counters uc WHERE uc.user_id = p_user;
    RETURN QUERY SELECT true, v_used, NULL::integer, NULL::text, false;
    RETURN;
  END IF;
  IF p_consume THEN
    SELECT q.allowed, q.used, q.quota, q.tier INTO v_allowed, v_used, v_quota, v_tier
      FROM public.consume_usage_quota_for('pdf', p_user) q;
    IF v_allowed IS NOT TRUE THEN
      RETURN QUERY SELECT false, v_used, v_quota, v_tier, false;
      RETURN;
    END IF;
  END IF;
  IF public.log_pdf_export(p_user, p_menu, p_menu_pass, p_export_key) IS NOT TRUE THEN
    RAISE EXCEPTION 'export_log_unavailable' USING ERRCODE = 'P0001';
  END IF;
  RETURN QUERY SELECT true, v_used, v_quota, v_tier, true;
END
$$;

CREATE FUNCTION public.validate_menu_event_metadata() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE pair record;
BEGIN
 IF NEW.source IS DISTINCT FROM 'server' OR NEW.event_type NOT IN ('menu_generated','menu_generation_failed','pdf_exported','export_failed','export_overflow','share_created','menu_cloned','checkout_started','purchase_completed','subscription_started','subscription_canceled','refund_issued') THEN RAISE EXCEPTION 'invalid_server_event'; END IF;
 IF jsonb_typeof(NEW.props)<>'object' OR pg_column_size(NEW.props)>8192 OR NEW.props - ARRAY['generator_version','model','settings_version','option_policy_version','input_hash','latency_ms','language','dish_count','reason_code','request_id','purchase_id','export_type','amount_cents','currency']<>'{}'::jsonb THEN RAISE EXCEPTION 'invalid_event_props'; END IF;
 FOR pair IN SELECT * FROM jsonb_each(NEW.props) LOOP
  IF jsonb_typeof(pair.value) NOT IN ('string','number','null','boolean') THEN RAISE EXCEPTION 'event_props_must_be_scalar'; END IF;
  IF jsonb_typeof(pair.value)='string' AND length(pair.value#>>'{}')>256 THEN RAISE EXCEPTION 'event_prop_too_long'; END IF;
  IF pair.key IN ('latency_ms','dish_count','amount_cents','option_policy_version') AND pair.value<>'null'::jsonb THEN
   IF jsonb_typeof(pair.value)<>'number' THEN RAISE EXCEPTION 'event_prop_expected_integer'; END IF;
   IF (pair.value#>>'{}')::numeric<0 OR (pair.value#>>'{}')::numeric<>trunc((pair.value#>>'{}')::numeric) THEN RAISE EXCEPTION 'event_prop_expected_nonnegative_integer'; END IF;
  END IF;
 END LOOP;
 RETURN NEW;
END $$;

CREATE FUNCTION public.validate_setting_mutation() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
BEGIN
 PERFORM public.validate_setting_value(NEW.value_type,NEW.value,NEW.constraints);
 IF TG_OP='UPDATE' THEN
  IF NEW.version IS DISTINCT FROM OLD.version+1 THEN RAISE EXCEPTION 'setting_version_conflict' USING ERRCODE='PT409'; END IF;
  -- Read-only settings change only through the guided price sync, which names the exact key it may write.
  IF COALESCE((OLD.constraints->>'read_only')::boolean,false)
     AND current_setting('eatae.guided_sync_keys',true) IS DISTINCT FROM NULL
     AND OLD.key = ANY(string_to_array(current_setting('eatae.guided_sync_keys',true),','))
     AND OLD.key ~ '^subscription\.(home_chef|pro_host)\.(monthly|annual)_price_(id|cents)$' THEN
   RETURN NEW;
  END IF;
  IF COALESCE((OLD.constraints->>'read_only')::boolean,false) THEN RAISE EXCEPTION 'guided_or_readonly_setting'; END IF;
 END IF;
 RETURN NEW;
END $_$;

CREATE FUNCTION public.validate_setting_value(p_type text, p_value jsonb, p_constraints jsonb) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
DECLARE lang text; content text; token text; n numeric; item jsonb;
BEGIN
 IF p_value IS NULL OR p_value='null'::jsonb THEN RAISE EXCEPTION 'setting_value_required'; END IF;
 IF p_type='bool' THEN
  IF jsonb_typeof(p_value)<>'boolean' THEN RAISE EXCEPTION 'expected_boolean'; END IF;
 ELSIF p_type IN ('int','money_cents') THEN
  IF jsonb_typeof(p_value)<>'number' THEN RAISE EXCEPTION 'expected_integer'; END IF;
  n:=(p_value#>>'{}')::numeric;
  IF n<>trunc(n) OR n<COALESCE((p_constraints->>'min')::numeric,0) OR n>COALESCE((p_constraints->>'max')::numeric,1000000) THEN RAISE EXCEPTION 'setting_out_of_range'; END IF;
 ELSIF p_type='text_i18n' THEN
  IF jsonb_typeof(p_value)<>'object' OR p_value - ARRAY['en','zh'] <> '{}'::jsonb THEN RAISE EXCEPTION 'expected_en_zh_object'; END IF;
  FOREACH lang IN ARRAY ARRAY['en','zh'] LOOP
   IF jsonb_typeof(p_value->lang)<>'string' OR length(trim(COALESCE(p_value->>lang,'')))=0 THEN RAISE EXCEPTION 'both_languages_required'; END IF;
   content:=p_value->>lang;
   IF length(content)>COALESCE((p_constraints->>'max_length')::integer,4000) THEN RAISE EXCEPTION 'copy_too_long'; END IF;
   FOR token IN SELECT m[1] FROM regexp_matches(content,'\{([^{}]+)\}','g') AS m LOOP
    IF NOT COALESCE(p_constraints->'placeholders','[]'::jsonb) ? token THEN RAISE EXCEPTION 'invalid_placeholder: %',token; END IF;
   END LOOP;
   IF regexp_replace(content,'\{[^{}]+\}','','g') ~ '[{}]' THEN RAISE EXCEPTION 'invalid_placeholder_syntax'; END IF;
  END LOOP;
 ELSIF p_type IN ('enum','ref') THEN
  IF jsonb_typeof(p_value)<>'string' OR length(trim(p_value#>>'{}'))=0 THEN RAISE EXCEPTION 'expected_nonempty_string'; END IF;
  IF p_constraints ? 'enum' AND NOT (p_constraints->'enum') ? (p_value#>>'{}') THEN RAISE EXCEPTION 'invalid_enum_value'; END IF;
 ELSIF p_type='enum_set' THEN
  IF jsonb_typeof(p_value)<>'array' THEN RAISE EXCEPTION 'expected_enum_set'; END IF;
  FOR item IN SELECT * FROM jsonb_array_elements(p_value) LOOP
   IF jsonb_typeof(item)<>'string' OR NOT (p_constraints->'enum') ? (item#>>'{}') THEN RAISE EXCEPTION 'invalid_enum_value'; END IF;
  END LOOP;
 ELSE RAISE EXCEPTION 'unknown_setting_type'; END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 8. Object Comments
-- ----------------------------------------------------------------------------
COMMENT ON FUNCTION public.admin_feedback_quality_summary(p_days integer) IS 'Admin-only read-only aggregation of menu_feedback joined with generation_requests.provenance (no raw user text or owner IDs).';
COMMENT ON FUNCTION public.admin_grant_entitlement(p_user_id uuid, p_type text, p_menu_id uuid, p_tier text, p_duration_days integer, p_reason text) IS 'Admin-only manual entitlement grant for menu passes or subscriptions; strictly checks has_role(admin).';
COMMENT ON FUNCTION public.admin_list_pdf_exports(p_limit integer) IS 'Admin-only listing of recent PDF export log entries without PII (no email, user_id, or export_key).';
COMMENT ON FUNCTION public.admin_revoke_entitlement(p_entitlement_id uuid, p_reason text) IS 'Admin-only revocation of an active entitlement; strictly checks has_role(admin).';
COMMENT ON FUNCTION public.auth_email_status(p_email text) IS 'Sign-in email step status only (registered/not_registered/unconfirmed + provider bucket); service role only, called by check-email-status.';
COMMENT ON FUNCTION public.cleanup_generation_requests() IS 'Marks expired pending requests abandoned and refunds their unit; the same request ID can then be retried.';
COMMENT ON FUNCTION public.clone_shared_menu(p_source uuid) IS 'Clone shared overview and protected recipes atomically without copying private source input or purchases.';
COMMENT ON FUNCTION public.consume_usage_quota(p_kind text) IS 'DEPRECATED: verified server identity calls consume_usage_quota_for; no client quota writes.';
COMMENT ON FUNCTION public.delete_payment_records_for(p_user_id uuid) IS 'Account deletion payment handler; anonymizes subscription and ledger references, deletes customer mappings, and fails closed if active paid time is live.';
COMMENT ON FUNCTION public.enforce_saved_menu_limit() IS 'DEPRECATED: storage caps retired; compatibility trigger is a no-op.';
COMMENT ON FUNCTION public.expire_stale_pending_payments() IS 'Sweeps and marks abandoned pending checkout sessions older than 1 hour as expired.';
COMMENT ON FUNCTION public.expire_stale_pending_purchases() IS 'DEPRECATED (P2-WP05): neutralized no-op; replaced by public.expire_stale_pending_payments().';
COMMENT ON FUNCTION public.get_public_catalog(p_currency text, p_livemode boolean) IS 'Anon-readable public price catalog for display; exposes zero internal IDs or provider-specific price tokens.';
COMMENT ON FUNCTION public.get_shared_menu(p_menu_id uuid) IS 'DEPRECATED: use whitelisted shared-menu endpoint with explicit sharing consent.';
COMMENT ON FUNCTION public.get_stripe_billing_config() IS 'phase10-v1: required settings-only Stripe identifiers; current sandbox settings preserved, missing or invalid keys fail closed. Service-only, no secret values returned.';
COMMENT ON FUNCTION public.ingest_payment_event(p_provider text, p_provider_event_id text, p_livemode boolean, p_raw jsonb, p_normalized jsonb) IS 'Idempotent ingestion of webhook event payloads; returns event row id, is_new boolean, and current status.';
COMMENT ON FUNCTION public.purge_deleted_menus() IS 'phase9-restore-v1: service-only expired-menu purge; intentionally NOT scheduled.';
COMMENT ON FUNCTION public.purge_payment_event_payloads() IS 'Enforces DL6 90-day raw payload retention by NULL-ing raw webhook payloads past raw_purge_after.';
COMMENT ON FUNCTION public.retry_failed_payment_events() IS 'Re-queues failed webhook events under 10 attempts; moves 10+ attempt failures to dead letter status.';
COMMENT ON FUNCTION public.set_menu_unshared(p_menu uuid) IS 'wp6-reversible-sharing-v1: owner-only RPC to unshare a saved menu (sets is_shared = false).';
COMMENT ON FUNCTION public.shorten_deleted_menu_retention() IS 'phase10-v1: refund/dispute shortens only already-deleted menus to their original seven-day unpaid retention deadline, never extends an earlier deadline, and preserves another paid purchase.';
COMMENT ON FUNCTION public.update_setting(p_key text, p_new_value jsonb, p_expected_version integer, p_reason text, p_override_subscribers boolean, p_rollback_from bigint) IS 'Admin-only optimistic write. PT409 yields HTTP 409 without automatic transaction retries; refresh and explicitly resubmit. Atomic history, validation, cross-field guards.';
COMMENT ON FUNCTION public.validate_setting_mutation() IS 'Owned trigger validates inserted/updated rows via private validation helper without granting callers direct helper access; does not bypass update RPC authorization.';
COMMENT ON TABLE public.billing_subscriptions IS 'Provider-neutral subscription state and history; at most one live (active/trialing/past_due) row per user across all providers.';
COMMENT ON TABLE public.catalog_prices IS 'Provider-neutral price catalog mapping internal product_key and cycle to opaque provider_price_id, livemode, and integer amount_cents.';
COMMENT ON TABLE public.entitlements IS 'Access entitlement records independent of payment provider (menu_pass and subscription).';
COMMENT ON TABLE public.export_cleanup_codes IS 'Hashes of single-use export cleanup codes (5 min). No client access; reached only through issue/consume_export_cleanup_code.';
COMMENT ON TABLE public.generation_requests IS 'Durable per-user idempotency tombstones; abandoned requests are failed, never deleted or re-executed. Input hashes and server provenance only, no raw form or recipes.';
COMMENT ON COLUMN public.generation_requests.quota_charged_at IS 'When the current claim charged one weekly unit; cleared when a failed claim is refunded.';
COMMENT ON TABLE public.menu_events IS 'Append-only: no client inserts or updates. Service deletion reserved for retention/privacy maintenance; consent and retention scheduler ship before launch.';
COMMENT ON TABLE public.menu_purchases IS 'DEPRECATED (P2-WP05): replaced by public.payments and public.entitlements.';
COMMENT ON COLUMN public.menu_purchases.menu_title_snapshot IS 'Snapshot of menu title at time of purchase fulfillment; preserved if menu is deleted.';
COMMENT ON COLUMN public.menu_purchases.purchased_at IS 'When the purchase first became paid (set once).';
COMMENT ON COLUMN public.menu_purchases.had_active_subscription_at_purchase IS 'Active paid subscription at purchase time (set once); decides the Menu Pass refund rule.';
COMMENT ON COLUMN public.menu_purchases.refunded_amount_cents IS 'Cumulative refunded amount in cents (Stripe charge.amount_refunded); null when not refunded.';
COMMENT ON COLUMN public.menu_purchases.refunded_at IS 'Latest explicit refund timestamp from signed charge.refunded events; NULL for legacy records without a known timestamp. No historical backfill.';
COMMENT ON TABLE public.menu_recipes IS 'Server-only recipes; no client policies or grants. Access exclusively through the verified identity resolver.';
COMMENT ON VIEW public.option_policy_current IS 'Intentionally exposes only latest resolved policy, never private catalog snapshots or audit history. Underlying tables remain admin/service-only.';
COMMENT ON COLUMN public.payment_contexts.used_at IS 'Timestamp when this context was consumed. NULL means unused. Set atomically during retrieval to prevent replay attacks.';
COMMENT ON TABLE public.payment_customers IS 'User-to-provider customer ID mapping per (provider, livemode); never matches by email.';
COMMENT ON TABLE public.payment_events IS 'Inbound provider webhook log with livemode guard, deduplication, retry state, follow-ups, and 90-day raw payload retention.';
COMMENT ON TABLE public.payment_providers IS 'Payment providers registry (Phase 2 cutover applied)';
COMMENT ON TABLE public.payment_refunds IS 'Service-only per-adjustment refund ledger; deduplicates incremental provider refunds (e.g. Paddle adj_...) without double-counting.';
COMMENT ON TABLE public.payment_routes IS 'Priority-ordered routing rules mapping (kind, region, currency) to an enabled payment provider.';
COMMENT ON TABLE public.payments IS 'Provider-neutral money ledger: one row per checkout attempt or recurring charge, scoped by (provider, livemode).';
COMMENT ON TABLE public.pdf_export_log IS 'One row per successful PDF export for refund eligibility. Server-only writes; deleted with the account.';
COMMENT ON COLUMN public.profiles.cooking_methods IS 'User cooking-methods selection: {selected: string[], custom: string[], accordionExpanded: boolean}. Mirrors Step 2 Expansion taxonomy in src/data/cooking-methods.';
COMMENT ON COLUMN public.profiles.subscription_end_notice_dismissed IS 'Key of the subscription ending whose Billing notice the owner dismissed; a different ending shows the notice again.';
COMMENT ON COLUMN public.saved_menus.menu_data IS 'Whitelisted overview only. Full recipes are protected in menu_recipes; clients cannot insert or mutate overview/input/owner.';
COMMENT ON COLUMN public.saved_menus.status IS 'Auto-saved owner menus or soft deleted; legacy draft enum value is retired.';
COMMENT ON COLUMN public.saved_menus.generation_meta IS 'Immutable server-stamped provenance; request-linked generation carries measured model/settings/policy/latency, clones retain explicitly unavailable generation measurements.';
COMMENT ON COLUMN public.saved_menus.is_shared IS 'Explicit owner consent to public overview; never exposes recipes or input_data.';
COMMENT ON TABLE public.subscription_refunds IS 'DEPRECATED (P2-WP05): replaced by public.payments refund columns and public.entitlements.';
COMMENT ON TABLE public.subscription_scheduled_changes IS 'Service-only queue of scheduled subscription plan changes (P3-WP06 Paddle downgrades). Enforces at most one pending change per subscription via partial unique index.';
COMMENT ON TABLE public.subscription_starts IS 'DEPRECATED (P2-WP05): replaced by public.billing_subscriptions (first_paid_at, first_cycle_end).';
COMMENT ON TABLE public.subscriptions IS 'DEPRECATED (P2-WP05): replaced by public.billing_subscriptions and public.entitlements.';
COMMENT ON COLUMN public.subscriptions.cancel_at IS 'Stripe cancel_at: scheduled cancellation time (null when none). Written by check-subscription, resume-subscription and the webhook.';

-- ----------------------------------------------------------------------------
-- 9. Triggers (32 public triggers + 2 auth.users triggers)
-- ----------------------------------------------------------------------------
CREATE TRIGGER billing_subscriptions_start_immutable BEFORE INSERT OR UPDATE ON public.billing_subscriptions FOR EACH ROW EXECUTE FUNCTION public.preserve_billing_subscription_start();
CREATE TRIGGER end_access_on_refund_insert AFTER INSERT ON public.subscription_refunds FOR EACH ROW EXECUTE FUNCTION public.end_access_on_refund_insert();
CREATE TRIGGER enforce_saved_menu_limit_trg BEFORE INSERT OR UPDATE ON public.saved_menus FOR EACH ROW EXECUTE FUNCTION public.enforce_saved_menu_limit();
CREATE TRIGGER guard_revoked_entitlement BEFORE INSERT OR UPDATE ON public.entitlements FOR EACH ROW EXECUTE FUNCTION public.guard_revoked_entitlement();
CREATE TRIGGER guard_subscription_refund_write BEFORE INSERT OR UPDATE ON public.subscription_refunds FOR EACH ROW EXECUTE FUNCTION public.guard_subscription_refund_write();
CREATE TRIGGER menu_events_metadata_validation BEFORE INSERT ON public.menu_events FOR EACH ROW EXECUTE FUNCTION public.validate_menu_event_metadata();
CREATE TRIGGER menu_events_no_update BEFORE UPDATE ON public.menu_events FOR EACH ROW EXECUTE FUNCTION public.reject_menu_event_update();
CREATE TRIGGER menu_lifecycle_guard BEFORE UPDATE ON public.saved_menus FOR EACH ROW EXECUTE FUNCTION public.menu_lifecycle_guard();
CREATE TRIGGER menu_pass_purchase_context BEFORE INSERT OR UPDATE ON public.menu_purchases FOR EACH ROW EXECUTE FUNCTION public.stamp_menu_pass_purchase_context();
CREATE TRIGGER menu_provenance_immutable BEFORE UPDATE ON public.saved_menus FOR EACH ROW EXECUTE FUNCTION public.protect_menu_provenance();
CREATE TRIGGER option_policy_immutable BEFORE DELETE OR UPDATE ON public.option_policy_versions FOR EACH ROW EXECUTE FUNCTION public.reject_audit_mutation();
CREATE TRIGGER option_policy_no_truncate BEFORE TRUNCATE ON public.option_policy_versions FOR EACH STATEMENT EXECUTE FUNCTION public.reject_audit_mutation();
CREATE TRIGGER overview_recipe_boundary BEFORE INSERT OR UPDATE OF menu_data ON public.saved_menus FOR EACH ROW EXECUTE FUNCTION public.protect_menu_overview();
CREATE TRIGGER payment_refund_menu_retention AFTER UPDATE OF status ON public.payments FOR EACH ROW EXECUTE FUNCTION public.shorten_deleted_menu_retention_on_payment();
CREATE TRIGGER preserve_menu_pass_refund_facts BEFORE INSERT OR UPDATE OF refunded_amount_cents, refunded_at ON public.menu_purchases FOR EACH ROW EXECUTE FUNCTION public.preserve_menu_pass_refund_facts();
CREATE TRIGGER preserve_payment_refund_and_context_facts BEFORE INSERT OR UPDATE ON public.payments FOR EACH ROW EXECUTE FUNCTION public.preserve_payment_refund_and_context_facts();
CREATE TRIGGER prevent_paid_or_refunded_payment_delete BEFORE DELETE ON public.payments FOR EACH ROW EXECUTE FUNCTION public.prevent_paid_or_refunded_payment_delete();
CREATE TRIGGER prevent_refunded_billing_subscription_regrant BEFORE INSERT OR UPDATE ON public.billing_subscriptions FOR EACH ROW EXECUTE FUNCTION public.prevent_refunded_billing_subscription_regrant();
CREATE TRIGGER prevent_refunded_subscription_regrant BEFORE INSERT OR UPDATE ON public.subscriptions FOR EACH ROW EXECUTE FUNCTION public.prevent_refunded_subscription_regrant();
CREATE TRIGGER purchase_refund_retention AFTER UPDATE OF status ON public.menu_purchases FOR EACH ROW EXECUTE FUNCTION public.shorten_deleted_menu_retention();
CREATE TRIGGER settings_audit AFTER UPDATE ON public.app_settings FOR EACH ROW EXECUTE FUNCTION public.audit_setting_change();
CREATE TRIGGER settings_contract BEFORE INSERT OR UPDATE ON public.app_settings FOR EACH ROW EXECUTE FUNCTION public.validate_setting_mutation();
CREATE TRIGGER settings_history_immutable BEFORE DELETE OR UPDATE ON public.app_settings_history FOR EACH ROW EXECUTE FUNCTION public.reject_audit_mutation();
CREATE TRIGGER settings_history_no_truncate BEFORE TRUNCATE ON public.app_settings_history FOR EACH STATEMENT EXECUTE FUNCTION public.reject_audit_mutation();
CREATE TRIGGER stamp_menu_foundation BEFORE INSERT ON public.saved_menus FOR EACH ROW EXECUTE FUNCTION public.stamp_menu_foundation();
CREATE TRIGGER subscription_starts_immutable BEFORE UPDATE ON public.subscription_starts FOR EACH ROW EXECUTE FUNCTION public.reject_subscription_start_change();
CREATE TRIGGER sync_saved_menu_counter_trg AFTER INSERT OR DELETE OR UPDATE ON public.saved_menus FOR EACH ROW EXECUTE FUNCTION public.sync_saved_menu_counter();
CREATE TRIGGER update_menu_feedback_updated_at BEFORE UPDATE ON public.menu_feedback FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_saved_menus_updated_at BEFORE UPDATE ON public.saved_menus FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_subscriptions_updated_at BEFORE UPDATE ON public.subscriptions FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_usage_counters_updated_at BEFORE UPDATE ON public.usage_counters FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- auth.users account bootstrap triggers
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
DROP TRIGGER IF EXISTS on_auth_user_created_tier ON auth.users;
CREATE TRIGGER on_auth_user_created_tier AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user_tier();

-- ----------------------------------------------------------------------------
-- 10. Storage Buckets & Policies (avatars, menu-exports)
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('avatars', 'avatars', true),
  ('menu-exports', 'menu-exports', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Users can delete their own avatar" ON storage.objects;
CREATE POLICY "Users can delete their own avatar" ON storage.objects FOR DELETE USING (((bucket_id = 'avatars'::text) AND ((auth.uid())::text = (storage.foldername(name))[1])));
DROP POLICY IF EXISTS "Users can list their own avatar folder" ON storage.objects;
CREATE POLICY "Users can list their own avatar folder" ON storage.objects FOR SELECT TO authenticated USING (((bucket_id = 'avatars'::text) AND ((auth.uid())::text = (storage.foldername(name))[1])));
DROP POLICY IF EXISTS "Users can update their own avatar" ON storage.objects;
CREATE POLICY "Users can update their own avatar" ON storage.objects FOR UPDATE USING (((bucket_id = 'avatars'::text) AND ((auth.uid())::text = (storage.foldername(name))[1])));
DROP POLICY IF EXISTS "Users can upload their own avatar" ON storage.objects;
CREATE POLICY "Users can upload their own avatar" ON storage.objects FOR INSERT WITH CHECK (((bucket_id = 'avatars'::text) AND ((auth.uid())::text = (storage.foldername(name))[1])));

-- ----------------------------------------------------------------------------
-- 11. Row Level Security & Public Policies (R5: feedback & payment_contexts -> TO authenticated)
-- ----------------------------------------------------------------------------
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalog_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.export_cleanup_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.generation_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_recipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.option_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.option_policy_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_contexts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_routes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pdf_export_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_limit_windows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_menus ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_scheduled_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_starts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.waitlist_signups ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin can view all feedback" ON public.feedback FOR SELECT TO authenticated USING (public.has_role('admin'::text));
CREATE POLICY "Admin can view all feedback" ON public.menu_feedback FOR SELECT TO authenticated USING (public.has_role('admin'::text));
CREATE POLICY "Admin can view all menus" ON public.saved_menus FOR SELECT TO authenticated USING (public.has_role('admin'::text));
CREATE POLICY "Anyone can create draft menus" ON public.saved_menus FOR INSERT WITH CHECK ((((user_id IS NULL) AND (status = 'draft'::public.menu_status)) OR (auth.uid() = user_id)));
CREATE POLICY "Anyone can sign up for waitlist with valid email" ON public.waitlist_signups FOR INSERT TO authenticated, anon WITH CHECK (((email IS NOT NULL) AND (length(email) > 0) AND (email ~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'::text)));
CREATE POLICY "Deny all deletes on usage counters" ON public.usage_counters FOR DELETE USING (false);
CREATE POLICY "Deny all inserts on usage counters" ON public.usage_counters AS RESTRICTIVE FOR INSERT WITH CHECK (false);
CREATE POLICY "Deny all updates on usage counters" ON public.usage_counters FOR UPDATE USING (false);
CREATE POLICY "Deny delete on profiles" ON public.profiles FOR DELETE USING (false);
CREATE POLICY "Deny delete on subscriptions" ON public.subscriptions FOR DELETE USING (false);
CREATE POLICY "Deny delete on waitlist signups" ON public.waitlist_signups FOR DELETE USING (false);
CREATE POLICY "Deny update on waitlist signups" ON public.waitlist_signups FOR UPDATE USING (false);
CREATE POLICY "No public select on waitlist" ON public.waitlist_signups FOR SELECT USING (false);
CREATE POLICY "Owners read their billing subscriptions" ON public.billing_subscriptions FOR SELECT TO authenticated USING ((auth.uid() = user_id));
CREATE POLICY "Owners read their entitlements" ON public.entitlements FOR SELECT TO authenticated USING ((auth.uid() = user_id));
CREATE POLICY "Owners read their payment customers" ON public.payment_customers FOR SELECT TO authenticated USING ((auth.uid() = user_id));
CREATE POLICY "Owners read their payments" ON public.payments FOR SELECT TO authenticated USING ((auth.uid() = user_id));
CREATE POLICY "Owners read their subscription refunds" ON public.subscription_refunds FOR SELECT TO authenticated USING ((auth.uid() = user_id));
CREATE POLICY "Service role only" ON public.rate_limit_windows TO authenticated, anon USING (false) WITH CHECK (false);
CREATE POLICY "Service role only" ON public.user_roles TO authenticated, anon USING (false) WITH CHECK (false);
CREATE POLICY "Users can create their own payment contexts" ON public.payment_contexts FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));
CREATE POLICY "Users can delete their own feedback" ON public.feedback FOR DELETE TO authenticated USING ((auth.uid() = user_id));
CREATE POLICY "Users can delete their own feedback" ON public.menu_feedback FOR DELETE TO authenticated USING ((auth.uid() = user_id));
CREATE POLICY "Users can delete their own payment contexts" ON public.payment_contexts FOR DELETE TO authenticated USING ((auth.uid() = user_id));
CREATE POLICY "Users can insert their own feedback" ON public.menu_feedback FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));
CREATE POLICY "Users can insert their own profile" ON public.profiles FOR INSERT WITH CHECK ((auth.uid() = user_id));
CREATE POLICY "Users can submit their own feedback" ON public.feedback FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));
CREATE POLICY "Users can update their own feedback" ON public.feedback FOR UPDATE TO authenticated USING ((auth.uid() = user_id));
CREATE POLICY "Users can update their own feedback" ON public.menu_feedback FOR UPDATE TO authenticated USING ((auth.uid() = user_id));
CREATE POLICY "Users can update their own or claim draft menus" ON public.saved_menus FOR UPDATE TO authenticated USING (((auth.uid() = user_id) OR ((user_id IS NULL) AND (status = 'draft'::public.menu_status)))) WITH CHECK ((auth.uid() = user_id));
CREATE POLICY "Users can update their own payment contexts" ON public.payment_contexts FOR UPDATE TO authenticated USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));
CREATE POLICY "Users can update their own profile" ON public.profiles FOR UPDATE USING ((auth.uid() = user_id));
CREATE POLICY "Users can view their own feedback" ON public.feedback FOR SELECT TO authenticated USING ((auth.uid() = user_id));
CREATE POLICY "Users can view their own feedback" ON public.menu_feedback FOR SELECT TO authenticated USING ((auth.uid() = user_id));
CREATE POLICY "Users can view their own menus" ON public.saved_menus FOR SELECT USING ((auth.uid() = user_id));
CREATE POLICY "Users can view their own payment contexts" ON public.payment_contexts FOR SELECT TO authenticated USING ((auth.uid() = user_id));
CREATE POLICY "Users can view their own profile" ON public.profiles FOR SELECT USING ((auth.uid() = user_id));
CREATE POLICY "Users can view their own roles" ON public.user_roles FOR SELECT TO authenticated USING ((auth.uid() = user_id));
CREATE POLICY "Users can view their own subscription" ON public.subscriptions FOR SELECT USING ((auth.uid() = user_id));
CREATE POLICY "Users can view their own usage" ON public.usage_counters FOR SELECT USING ((auth.uid() = user_id));
CREATE POLICY generation_owner_read ON public.generation_requests FOR SELECT TO authenticated USING ((user_id = auth.uid()));
CREATE POLICY menu_events_admin_read ON public.menu_events FOR SELECT TO authenticated USING (public.has_role('admin'::text));
CREATE POLICY option_catalog_admin_read ON public.option_catalog FOR SELECT TO authenticated USING (public.has_role('admin'::text));
CREATE POLICY option_policy_admin_read ON public.option_policy_versions FOR SELECT TO authenticated USING (public.has_role('admin'::text));
CREATE POLICY payments_admin_read ON public.payments FOR SELECT TO authenticated USING (public.has_role('admin'::text));
CREATE POLICY purchase_owner_read ON public.menu_purchases FOR SELECT TO authenticated USING ((user_id = auth.uid()));
CREATE POLICY settings_anon_read ON public.app_settings FOR SELECT TO anon USING (is_public);
CREATE POLICY settings_authenticated_read ON public.app_settings FOR SELECT TO authenticated USING ((is_public OR public.has_role('admin'::text)));
CREATE POLICY settings_history_admin_read ON public.app_settings_history FOR SELECT TO authenticated USING (public.has_role('admin'::text));

-- ----------------------------------------------------------------------------
-- 12. Explicit Grants (R4, R5, R9 — independent of platform default privileges)
-- ----------------------------------------------------------------------------
-- 12a. Tables & Views
REVOKE ALL ON TABLE public.app_settings FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.app_settings TO anon;
GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.app_settings TO authenticated;
GRANT SELECT,INSERT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.app_settings TO service_role;

REVOKE ALL ON TABLE public.app_settings_history FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.app_settings_history TO anon;
GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.app_settings_history TO authenticated;
GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.app_settings_history TO service_role;

REVOKE ALL ON TABLE public.billing_subscriptions FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON TABLE public.billing_subscriptions TO service_role;
GRANT SELECT ON TABLE public.billing_subscriptions TO authenticated;

REVOKE ALL ON TABLE public.catalog_prices FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON TABLE public.catalog_prices TO service_role;

REVOKE ALL ON TABLE public.entitlements FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON TABLE public.entitlements TO service_role;
GRANT SELECT ON TABLE public.entitlements TO authenticated;

REVOKE ALL ON TABLE public.export_cleanup_codes FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON TABLE public.feedback FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.feedback TO authenticated;
GRANT ALL ON TABLE public.feedback TO service_role;

REVOKE ALL ON TABLE public.generation_requests FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON TABLE public.generation_requests TO anon;
GRANT ALL ON TABLE public.generation_requests TO authenticated;
GRANT ALL ON TABLE public.generation_requests TO service_role;

REVOKE ALL ON TABLE public.menu_events FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.menu_events TO anon;
GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.menu_events TO authenticated;
GRANT SELECT,REFERENCES,DELETE,TRIGGER,MAINTAIN ON TABLE public.menu_events TO service_role;

REVOKE ALL ON TABLE public.menu_feedback FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON TABLE public.menu_feedback TO anon;
GRANT ALL ON TABLE public.menu_feedback TO authenticated;
GRANT ALL ON TABLE public.menu_feedback TO service_role;

REVOKE ALL ON TABLE public.menu_purchases FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT,INSERT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN,UPDATE ON TABLE public.menu_purchases TO anon;
GRANT SELECT,INSERT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN,UPDATE ON TABLE public.menu_purchases TO authenticated;
GRANT ALL ON TABLE public.menu_purchases TO service_role;

REVOKE ALL ON TABLE public.menu_recipes FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON TABLE public.menu_recipes TO service_role;

REVOKE ALL ON TABLE public.option_catalog FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.option_catalog TO anon;
GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.option_catalog TO authenticated;
GRANT SELECT,INSERT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.option_catalog TO service_role;

REVOKE ALL ON TABLE public.option_policy_versions FROM PUBLIC, anon, authenticated, service_role;
GRANT REFERENCES,TRIGGER,MAINTAIN ON TABLE public.option_policy_versions TO anon;
GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.option_policy_versions TO authenticated;
GRANT SELECT,INSERT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.option_policy_versions TO service_role;

REVOKE ALL ON TABLE public.option_policy_current FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.option_policy_current TO anon, authenticated;
GRANT ALL ON TABLE public.option_policy_current TO service_role;

REVOKE ALL ON TABLE public.payment_contexts FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.payment_contexts TO authenticated;
GRANT ALL ON TABLE public.payment_contexts TO service_role;

REVOKE ALL ON TABLE public.payment_customers FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON TABLE public.payment_customers TO service_role;
GRANT SELECT ON TABLE public.payment_customers TO authenticated;

REVOKE ALL ON TABLE public.payment_events FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON TABLE public.payment_events TO service_role;

REVOKE ALL ON TABLE public.payment_providers FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON TABLE public.payment_providers TO service_role;

REVOKE ALL ON TABLE public.payment_refunds FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON TABLE public.payment_refunds TO service_role;

REVOKE ALL ON TABLE public.payment_routes FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON TABLE public.payment_routes TO service_role;

REVOKE ALL ON TABLE public.payments FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON TABLE public.payments TO service_role;
GRANT SELECT ON TABLE public.payments TO authenticated;

REVOKE ALL ON TABLE public.pdf_export_log FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON TABLE public.pdf_export_log TO service_role;

REVOKE ALL ON TABLE public.profiles FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON TABLE public.profiles TO anon;
GRANT ALL ON TABLE public.profiles TO authenticated;
GRANT ALL ON TABLE public.profiles TO service_role;

REVOKE ALL ON TABLE public.rate_limit_windows FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON TABLE public.rate_limit_windows TO anon;
GRANT ALL ON TABLE public.rate_limit_windows TO authenticated;
GRANT ALL ON TABLE public.rate_limit_windows TO service_role;

REVOKE ALL ON TABLE public.saved_menus FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.saved_menus TO anon;
GRANT SELECT ON TABLE public.saved_menus TO authenticated;
GRANT ALL ON TABLE public.saved_menus TO service_role;

REVOKE ALL ON TABLE public.subscription_refunds FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON TABLE public.subscription_refunds TO service_role;
GRANT SELECT ON TABLE public.subscription_refunds TO authenticated;

REVOKE ALL ON TABLE public.subscription_scheduled_changes FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON TABLE public.subscription_scheduled_changes TO service_role;

REVOKE ALL ON TABLE public.subscription_starts FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON TABLE public.subscription_starts TO service_role;

REVOKE ALL ON TABLE public.subscriptions FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON TABLE public.subscriptions TO anon;
GRANT ALL ON TABLE public.subscriptions TO authenticated;
GRANT ALL ON TABLE public.subscriptions TO service_role;

REVOKE ALL ON TABLE public.usage_counters FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON TABLE public.usage_counters TO anon;
GRANT ALL ON TABLE public.usage_counters TO authenticated;
GRANT ALL ON TABLE public.usage_counters TO service_role;

REVOKE ALL ON TABLE public.user_roles FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON TABLE public.user_roles TO anon;
GRANT ALL ON TABLE public.user_roles TO authenticated;
GRANT ALL ON TABLE public.user_roles TO service_role;

REVOKE ALL ON TABLE public.waitlist_signups FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON TABLE public.waitlist_signups TO anon;
GRANT ALL ON TABLE public.waitlist_signups TO authenticated;
GRANT ALL ON TABLE public.waitlist_signups TO service_role;

-- 12b. Column-Level Grants
GRANT UPDATE(menu_name) ON TABLE public.saved_menus TO authenticated;
GRANT UPDATE(status) ON TABLE public.saved_menus TO authenticated;

-- 12c. Sequences
REVOKE ALL ON SEQUENCE public.app_settings_history_id_seq FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON SEQUENCE public.app_settings_history_id_seq TO anon;
GRANT ALL ON SEQUENCE public.app_settings_history_id_seq TO authenticated;
GRANT ALL ON SEQUENCE public.app_settings_history_id_seq TO service_role;

REVOKE ALL ON SEQUENCE public.option_policy_versions_version_seq FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON SEQUENCE public.option_policy_versions_version_seq TO anon;
GRANT ALL ON SEQUENCE public.option_policy_versions_version_seq TO authenticated;
GRANT ALL ON SEQUENCE public.option_policy_versions_version_seq TO service_role;

-- 12d. Functions (86 functions)
REVOKE ALL ON FUNCTION public.admin_feedback_quality_summary(p_days integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.admin_feedback_quality_summary(p_days integer) TO authenticated;
GRANT ALL ON FUNCTION public.admin_feedback_quality_summary(p_days integer) TO service_role;

REVOKE ALL ON FUNCTION public.admin_grant_entitlement(p_user_id uuid, p_type text, p_menu_id uuid, p_tier text, p_duration_days integer, p_reason text) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.admin_grant_entitlement(p_user_id uuid, p_type text, p_menu_id uuid, p_tier text, p_duration_days integer, p_reason text) TO authenticated;
GRANT ALL ON FUNCTION public.admin_grant_entitlement(p_user_id uuid, p_type text, p_menu_id uuid, p_tier text, p_duration_days integer, p_reason text) TO service_role;

REVOKE ALL ON FUNCTION public.admin_list_pdf_exports(p_limit integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.admin_list_pdf_exports(p_limit integer) TO authenticated;
GRANT ALL ON FUNCTION public.admin_list_pdf_exports(p_limit integer) TO service_role;

REVOKE ALL ON FUNCTION public.admin_refund_eligibility(p_email text, p_as_of timestamp with time zone) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.admin_refund_eligibility(p_email text, p_as_of timestamp with time zone) TO authenticated;
GRANT ALL ON FUNCTION public.admin_refund_eligibility(p_email text, p_as_of timestamp with time zone) TO service_role;

REVOKE ALL ON FUNCTION public.admin_revoke_entitlement(p_entitlement_id uuid, p_reason text) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.admin_revoke_entitlement(p_entitlement_id uuid, p_reason text) TO authenticated;
GRANT ALL ON FUNCTION public.admin_revoke_entitlement(p_entitlement_id uuid, p_reason text) TO service_role;

REVOKE ALL ON FUNCTION public.apply_payment_event(p_event_id uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.apply_payment_event(p_event_id uuid) TO service_role;

REVOKE ALL ON FUNCTION public.audit_setting_change() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.audit_setting_change() TO service_role;

REVOKE ALL ON FUNCTION public.auth_email_status(p_email text) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.auth_email_status(p_email text) TO service_role;

REVOKE ALL ON FUNCTION public.begin_generation_request(p_user uuid, p_request uuid, p_input_hash text, p_provenance jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.begin_generation_request(p_user uuid, p_request uuid, p_input_hash text, p_provenance jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.check_rate_limit(p_key text, p_window_seconds integer, p_max_count integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.check_rate_limit(p_key text, p_window_seconds integer, p_max_count integer) TO service_role;

REVOKE ALL ON FUNCTION public.cleanup_expired_payment_contexts() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.cleanup_expired_payment_contexts() TO service_role;

REVOKE ALL ON FUNCTION public.cleanup_expired_rate_limit_windows() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.cleanup_expired_rate_limit_windows() TO service_role;

REVOKE ALL ON FUNCTION public.cleanup_generation_requests() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.cleanup_generation_requests() TO service_role;

REVOKE ALL ON FUNCTION public.clone_shared_menu(p_source uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.clone_shared_menu(p_source uuid) TO authenticated;
GRANT ALL ON FUNCTION public.clone_shared_menu(p_source uuid) TO service_role;

REVOKE ALL ON FUNCTION public.consume_export_cleanup_code(p_code text) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.consume_export_cleanup_code(p_code text) TO service_role;

REVOKE ALL ON FUNCTION public.consume_usage_quota(p_kind text) FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.consume_usage_quota_for(p_kind text, p_user uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.consume_usage_quota_for(p_kind text, p_user uuid) TO service_role;

REVOKE ALL ON FUNCTION public.delete_payment_records_for(p_user_id uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.delete_payment_records_for(p_user_id uuid) TO service_role;

REVOKE ALL ON FUNCTION public.delete_refund_records_for(p_user uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.delete_refund_records_for(p_user uuid) TO service_role;

REVOKE ALL ON FUNCTION public.dismiss_subscription_end_notice(p_key text) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.dismiss_subscription_end_notice(p_key text) TO authenticated;
GRANT ALL ON FUNCTION public.dismiss_subscription_end_notice(p_key text) TO service_role;

REVOKE ALL ON FUNCTION public.emit_menu_event(p_event_type text, p_user_id uuid, p_menu_id uuid, p_props jsonb, p_app_version text) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.emit_menu_event(p_event_type text, p_user_id uuid, p_menu_id uuid, p_props jsonb, p_app_version text) TO service_role;

REVOKE ALL ON FUNCTION public.end_access_on_refund_insert() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.end_access_on_refund_insert() TO service_role;

REVOKE ALL ON FUNCTION public.enforce_saved_menu_limit() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.enforce_saved_menu_limit() TO service_role;

REVOKE ALL ON FUNCTION public.ensure_account_rows() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.ensure_account_rows() TO authenticated;
GRANT ALL ON FUNCTION public.ensure_account_rows() TO service_role;

REVOKE ALL ON FUNCTION public.ensure_account_rows_for(p_user uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.ensure_account_rows_for(p_user uuid) TO service_role;

REVOKE ALL ON FUNCTION public.ensure_usage_counters_exist() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.ensure_usage_counters_exist() TO service_role;

REVOKE ALL ON FUNCTION public.expire_stale_pending_payments() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.expire_stale_pending_payments() TO service_role;

REVOKE ALL ON FUNCTION public.expire_stale_pending_purchases() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.expire_stale_pending_purchases() TO service_role;

REVOKE ALL ON FUNCTION public.fail_generation_request(p_user uuid, p_request uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.fail_generation_request(p_user uuid, p_request uuid) TO service_role;

REVOKE ALL ON FUNCTION public.finish_generation_request(p_user uuid, p_request uuid, p_input jsonb, p_overview jsonb, p_recipes jsonb, p_latency integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.finish_generation_request(p_user uuid, p_request uuid, p_input jsonb, p_overview jsonb, p_recipes jsonb, p_latency integer) TO service_role;

REVOKE ALL ON FUNCTION public.generation_pending_expiry_minutes() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.generation_pending_expiry_minutes() TO service_role;

REVOKE ALL ON FUNCTION public.get_effective_limits() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.get_effective_limits() TO authenticated;
GRANT ALL ON FUNCTION public.get_effective_limits() TO service_role;

REVOKE ALL ON FUNCTION public.get_public_catalog(p_currency text, p_livemode boolean) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.get_public_catalog(p_currency text, p_livemode boolean) TO anon;
GRANT ALL ON FUNCTION public.get_public_catalog(p_currency text, p_livemode boolean) TO authenticated;
GRANT ALL ON FUNCTION public.get_public_catalog(p_currency text, p_livemode boolean) TO service_role;

REVOKE ALL ON FUNCTION public.get_shared_menu(p_menu_id uuid) FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_shared_menu_for(p_menu_id uuid, p_viewer uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.get_shared_menu_for(p_menu_id uuid, p_viewer uuid) TO service_role;

REVOKE ALL ON FUNCTION public.get_stripe_billing_config() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.get_stripe_billing_config() TO service_role;

REVOKE ALL ON FUNCTION public.get_tier_limits(p_tier public.subscription_tier) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.get_tier_limits(p_tier public.subscription_tier) TO service_role;

REVOKE ALL ON FUNCTION public.guard_revoked_entitlement() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.guard_revoked_entitlement() TO service_role;

REVOKE ALL ON FUNCTION public.guard_subscription_refund_write() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.guard_subscription_refund_write() TO service_role;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.handle_new_user() TO service_role;

REVOKE ALL ON FUNCTION public.handle_new_user_tier() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.handle_new_user_tier() TO service_role;

REVOKE ALL ON FUNCTION public.has_role(check_role text) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.has_role(check_role text) TO authenticated;
GRANT ALL ON FUNCTION public.has_role(check_role text) TO service_role;

REVOKE ALL ON FUNCTION public.ingest_payment_event(p_provider text, p_provider_event_id text, p_livemode boolean, p_raw jsonb, p_normalized jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.ingest_payment_event(p_provider text, p_provider_event_id text, p_livemode boolean, p_raw jsonb, p_normalized jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.issue_export_cleanup_code() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.issue_export_cleanup_code() TO service_role;

REVOKE ALL ON FUNCTION public.log_pdf_export(p_user uuid, p_menu uuid, p_menu_pass boolean, p_export_key text) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.log_pdf_export(p_user uuid, p_menu uuid, p_menu_pass boolean, p_export_key text) TO service_role;

REVOKE ALL ON FUNCTION public.menu_lifecycle_guard() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.menu_lifecycle_guard() TO anon;
GRANT ALL ON FUNCTION public.menu_lifecycle_guard() TO authenticated;
GRANT ALL ON FUNCTION public.menu_lifecycle_guard() TO service_role;

REVOKE ALL ON FUNCTION public.my_refund_eligibility() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.my_refund_eligibility() TO authenticated;
GRANT ALL ON FUNCTION public.my_refund_eligibility() TO service_role;

REVOKE ALL ON FUNCTION public.persist_generated_menu(p_user uuid, p_input jsonb, p_overview jsonb, p_recipes jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.persist_generated_menu(p_user uuid, p_input jsonb, p_overview jsonb, p_recipes jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.preserve_billing_subscription_start() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.preserve_billing_subscription_start() TO service_role;

REVOKE ALL ON FUNCTION public.preserve_menu_pass_refund_facts() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.preserve_menu_pass_refund_facts() TO service_role;

REVOKE ALL ON FUNCTION public.preserve_payment_refund_and_context_facts() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.preserve_payment_refund_and_context_facts() TO service_role;

REVOKE ALL ON FUNCTION public.prevent_paid_or_refunded_payment_delete() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.prevent_paid_or_refunded_payment_delete() TO service_role;

REVOKE ALL ON FUNCTION public.prevent_refunded_billing_subscription_regrant() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.prevent_refunded_billing_subscription_regrant() TO service_role;

REVOKE ALL ON FUNCTION public.prevent_refunded_subscription_regrant() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.prevent_refunded_subscription_regrant() TO service_role;

REVOKE ALL ON FUNCTION public.protect_menu_overview() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.protect_menu_overview() TO service_role;

REVOKE ALL ON FUNCTION public.protect_menu_provenance() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.protect_menu_provenance() TO service_role;

REVOKE ALL ON FUNCTION public.publish_option_policy(p_reason text, p_rollback bigint) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.publish_option_policy(p_reason text, p_rollback bigint) TO service_role;

REVOKE ALL ON FUNCTION public.purge_deleted_menus() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.purge_deleted_menus() TO service_role;

REVOKE ALL ON FUNCTION public.purge_payment_event_payloads() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.purge_payment_event_payloads() TO service_role;

REVOKE ALL ON FUNCTION public.record_subscription_start(p_user uuid, p_subscription text, p_started_at timestamp with time zone, p_period_start timestamp with time zone, p_period_end timestamp with time zone) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.record_subscription_start(p_user uuid, p_subscription text, p_started_at timestamp with time zone, p_period_start timestamp with time zone, p_period_end timestamp with time zone) TO service_role;

REVOKE ALL ON FUNCTION public.refund_eligibility_for(p_user uuid, p_as_of timestamp with time zone) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.refund_eligibility_for(p_user uuid, p_as_of timestamp with time zone) TO service_role;

REVOKE ALL ON FUNCTION public.refund_generation_quota(p_user uuid, p_request uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.refund_generation_quota(p_user uuid, p_request uuid) TO service_role;

REVOKE ALL ON FUNCTION public.reject_audit_mutation() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.reject_audit_mutation() TO service_role;

REVOKE ALL ON FUNCTION public.reject_menu_event_update() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.reject_menu_event_update() TO service_role;

REVOKE ALL ON FUNCTION public.reject_subscription_start_change() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.reject_subscription_start_change() TO service_role;

REVOKE ALL ON FUNCTION public.reset_weekly_counters_if_needed() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.reset_weekly_counters_if_needed() TO service_role;

REVOKE ALL ON FUNCTION public.resolve_checkout_route(p_user_id uuid, p_kind text, p_cycle text, p_region text, p_currency text, p_livemode boolean) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.resolve_checkout_route(p_user_id uuid, p_kind text, p_cycle text, p_region text, p_currency text, p_livemode boolean) TO service_role;

REVOKE ALL ON FUNCTION public.restore_saved_menu(p_menu uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.restore_saved_menu(p_menu uuid) TO authenticated;
GRANT ALL ON FUNCTION public.restore_saved_menu(p_menu uuid) TO service_role;

REVOKE ALL ON FUNCTION public.retry_failed_payment_events() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.retry_failed_payment_events() TO service_role;

REVOKE ALL ON FUNCTION public.rollback_option_policy(p_version bigint, p_expected_version bigint, p_reason text) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.rollback_option_policy(p_version bigint, p_expected_version bigint, p_reason text) TO authenticated;
GRANT ALL ON FUNCTION public.rollback_option_policy(p_version bigint, p_expected_version bigint, p_reason text) TO service_role;

REVOKE ALL ON FUNCTION public.rollback_setting(p_history_id bigint, p_expected_version integer, p_reason text) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.rollback_setting(p_history_id bigint, p_expected_version integer, p_reason text) TO authenticated;
GRANT ALL ON FUNCTION public.rollback_setting(p_history_id bigint, p_expected_version integer, p_reason text) TO service_role;

REVOKE ALL ON FUNCTION public.set_menu_shared(p_menu uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.set_menu_shared(p_menu uuid) TO authenticated;
GRANT ALL ON FUNCTION public.set_menu_shared(p_menu uuid) TO service_role;

REVOKE ALL ON FUNCTION public.set_menu_unshared(p_menu uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.set_menu_unshared(p_menu uuid) TO authenticated;
GRANT ALL ON FUNCTION public.set_menu_unshared(p_menu uuid) TO service_role;

REVOKE ALL ON FUNCTION public.shorten_deleted_menu_retention() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.shorten_deleted_menu_retention() TO service_role;

REVOKE ALL ON FUNCTION public.shorten_deleted_menu_retention_on_payment() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.shorten_deleted_menu_retention_on_payment() TO service_role;

REVOKE ALL ON FUNCTION public.stamp_menu_foundation() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.stamp_menu_foundation() TO service_role;

REVOKE ALL ON FUNCTION public.stamp_menu_pass_purchase_context() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.stamp_menu_pass_purchase_context() TO service_role;

REVOKE ALL ON FUNCTION public.sync_saved_menu_counter() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.sync_saved_menu_counter() TO service_role;

REVOKE ALL ON FUNCTION public.sync_subscription_price(p_tier text, p_cycle text, p_new_price_cents integer, p_new_price_id text, p_reason text) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.sync_subscription_price(p_tier text, p_cycle text, p_new_price_cents integer, p_new_price_id text, p_reason text) TO service_role;

REVOKE ALL ON FUNCTION public.update_option(p_option_id text, p_tier text, p_status text, p_expected_version bigint, p_reason text) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.update_option(p_option_id text, p_tier text, p_status text, p_expected_version bigint, p_reason text) TO authenticated;
GRANT ALL ON FUNCTION public.update_option(p_option_id text, p_tier text, p_status text, p_expected_version bigint, p_reason text) TO service_role;

REVOKE ALL ON FUNCTION public.update_setting(p_key text, p_new_value jsonb, p_expected_version integer, p_reason text, p_override_subscribers boolean, p_rollback_from bigint) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.update_setting(p_key text, p_new_value jsonb, p_expected_version integer, p_reason text, p_override_subscribers boolean, p_rollback_from bigint) TO authenticated;
GRANT ALL ON FUNCTION public.update_setting(p_key text, p_new_value jsonb, p_expected_version integer, p_reason text, p_override_subscribers boolean, p_rollback_from bigint) TO service_role;

REVOKE ALL ON FUNCTION public.update_updated_at_column() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.update_updated_at_column() TO anon;
GRANT ALL ON FUNCTION public.update_updated_at_column() TO authenticated;
GRANT ALL ON FUNCTION public.update_updated_at_column() TO service_role;

REVOKE ALL ON FUNCTION public.use_pdf_export_for(p_user uuid, p_menu uuid, p_menu_pass boolean, p_export_key text, p_consume boolean) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.use_pdf_export_for(p_user uuid, p_menu uuid, p_menu_pass boolean, p_export_key text, p_consume boolean) TO service_role;

REVOKE ALL ON FUNCTION public.validate_menu_event_metadata() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.validate_menu_event_metadata() TO service_role;

REVOKE ALL ON FUNCTION public.validate_setting_mutation() FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.validate_setting_mutation() TO service_role;

REVOKE ALL ON FUNCTION public.validate_setting_value(p_type text, p_value jsonb, p_constraints jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON FUNCTION public.validate_setting_value(p_type text, p_value jsonb, p_constraints jsonb) TO service_role;

SET check_function_bodies = true;
