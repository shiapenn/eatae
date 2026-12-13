export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      app_settings: {
        Row: {
          affects: string[]
          audit_only: boolean
          constraints: NonNullable<Json>
          description: NonNullable<Json>
          group_name: string
          is_public: boolean
          key: string
          updated_at: string
          updated_by: string | null
          value: NonNullable<Json>
          value_type: string
          version: number
        }
        ComputedFields: never
        Insert: {
          affects?: string[]
          audit_only?: boolean
          constraints?: NonNullable<Json>
          description?: NonNullable<Json>
          group_name: string
          is_public?: boolean
          key: string
          updated_at?: string
          updated_by?: string | null
          value: NonNullable<Json>
          value_type: string
          version?: number
        }
        Update: {
          affects?: string[]
          audit_only?: boolean
          constraints?: NonNullable<Json>
          description?: NonNullable<Json>
          group_name?: string
          is_public?: boolean
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
          value_type?: string
          version?: number
        }
        Relationships: []
      }
      app_settings_history: {
        Row: {
          changed_at: string
          changed_by: string | null
          id: number
          key: string
          new_value: NonNullable<Json>
          old_value: NonNullable<Json>
          reason: string
          rolled_back_from: number | null
          version: number
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by?: string | null
          id?: never
          key: string
          new_value: NonNullable<Json>
          old_value: NonNullable<Json>
          reason: string
          rolled_back_from?: number | null
          version: number
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          id?: never
          key?: string
          new_value?: NonNullable<Json>
          old_value?: NonNullable<Json>
          reason?: string
          rolled_back_from?: number | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "app_settings_history_key_fkey"
            columns: ["key"]
            isOneToOne: false
            referencedRelation: "app_settings"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "app_settings_history_rolled_back_from_fkey"
            columns: ["rolled_back_from"]
            isOneToOne: false
            referencedRelation: "app_settings_history"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_subscriptions: {
        Row: {
          billing_cycle: string
          cancel_at: string | null
          cancel_at_period_end: boolean
          canceled_at: string | null
          created_at: string
          current_period_end: string | null
          current_period_start: string | null
          end_notice_dismissed_at: string | null
          first_cycle_end: string | null
          first_paid_at: string | null
          id: string
          livemode: boolean
          provider: string
          provider_customer_id: string | null
          provider_price_id: string | null
          provider_subscription_id: string
          status: string
          tier: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          billing_cycle: string
          cancel_at?: string | null
          cancel_at_period_end?: boolean
          canceled_at?: string | null
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          end_notice_dismissed_at?: string | null
          first_cycle_end?: string | null
          first_paid_at?: string | null
          id?: string
          livemode?: boolean
          provider: string
          provider_customer_id?: string | null
          provider_price_id?: string | null
          provider_subscription_id: string
          status: string
          tier: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          billing_cycle?: string
          cancel_at?: string | null
          cancel_at_period_end?: boolean
          canceled_at?: string | null
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          end_notice_dismissed_at?: string | null
          first_cycle_end?: string | null
          first_paid_at?: string | null
          id?: string
          livemode?: boolean
          provider?: string
          provider_customer_id?: string | null
          provider_price_id?: string | null
          provider_subscription_id?: string
          status?: string
          tier?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "billing_subscriptions_provider_fkey"
            columns: ["provider"]
            isOneToOne: false
            referencedRelation: "payment_providers"
            referencedColumns: ["provider"]
          },
        ]
      }
      catalog_prices: {
        Row: {
          active: boolean
          amount_cents: number
          created_at: string
          currency: string
          cycle: string
          id: string
          livemode: boolean
          product_key: string
          provider: string
          provider_price_id: string
          provider_product_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          amount_cents: number
          created_at?: string
          currency?: string
          cycle: string
          id?: string
          livemode?: boolean
          product_key: string
          provider: string
          provider_price_id: string
          provider_product_id?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          amount_cents?: number
          created_at?: string
          currency?: string
          cycle?: string
          id?: string
          livemode?: boolean
          product_key?: string
          provider?: string
          provider_price_id?: string
          provider_product_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "catalog_prices_provider_fkey"
            columns: ["provider"]
            isOneToOne: false
            referencedRelation: "payment_providers"
            referencedColumns: ["provider"]
          },
        ]
      }
      entitlements: {
        Row: {
          admin_actor: string | null
          admin_reason: string | null
          created_at: string
          ends_at: string | null
          id: string
          menu_id: string | null
          payment_id: string | null
          revoked_at: string | null
          revoked_reason: string | null
          source: string
          starts_at: string
          status: string
          subscription_id: string | null
          tier: string | null
          type: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          admin_actor?: string | null
          admin_reason?: string | null
          created_at?: string
          ends_at?: string | null
          id?: string
          menu_id?: string | null
          payment_id?: string | null
          revoked_at?: string | null
          revoked_reason?: string | null
          source: string
          starts_at?: string
          status?: string
          subscription_id?: string | null
          tier?: string | null
          type: string
          updated_at?: string
          user_id: string
        }
        Update: {
          admin_actor?: string | null
          admin_reason?: string | null
          created_at?: string
          ends_at?: string | null
          id?: string
          menu_id?: string | null
          payment_id?: string | null
          revoked_at?: string | null
          revoked_reason?: string | null
          source?: string
          starts_at?: string
          status?: string
          subscription_id?: string | null
          tier?: string | null
          type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "entitlements_menu_id_fkey"
            columns: ["menu_id"]
            isOneToOne: false
            referencedRelation: "saved_menus"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entitlements_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entitlements_subscription_id_fkey"
            columns: ["subscription_id"]
            isOneToOne: false
            referencedRelation: "billing_subscriptions"
            referencedColumns: ["id"]
          },
        ]
      }
      export_cleanup_codes: {
        Row: {
          code_hash: string
          created_at: string
          expires_at: string
        }
        ComputedFields: never
        Insert: {
          code_hash: string
          created_at?: string
          expires_at: string
        }
        Update: {
          code_hash?: string
          created_at?: string
          expires_at?: string
        }
        Relationships: []
      }
      feedback: {
        Row: {
          browser_info: string | null
          category: string
          created_at: string
          current_url: string | null
          device_info: string | null
          id: string
          location_city: string | null
          location_country: string | null
          message: string
          user_email: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          browser_info?: string | null
          category: string
          created_at?: string
          current_url?: string | null
          device_info?: string | null
          id?: string
          location_city?: string | null
          location_country?: string | null
          message: string
          user_email: string
          user_id: string
        }
        Update: {
          browser_info?: string | null
          category?: string
          created_at?: string
          current_url?: string | null
          device_info?: string | null
          id?: string
          location_city?: string | null
          location_country?: string | null
          message?: string
          user_email?: string
          user_id?: string
        }
        Relationships: []
      }
      generation_requests: {
        Row: {
          created_at: string
          error_code: string | null
          input_hash: string
          menu_id: string | null
          provenance: NonNullable<Json>
          quota_charged_at: string | null
          quota_counted: boolean
          quota_result: Json | null
          request_id: string
          response_status: number | null
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_code?: string | null
          input_hash: string
          menu_id?: string | null
          provenance?: NonNullable<Json>
          quota_charged_at?: string | null
          quota_counted?: boolean
          quota_result?: Json | null
          request_id: string
          response_status?: number | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          error_code?: string | null
          input_hash?: string
          menu_id?: string | null
          provenance?: NonNullable<Json>
          quota_charged_at?: string | null
          quota_counted?: boolean
          quota_result?: Json | null
          request_id?: string
          response_status?: number | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "generation_requests_menu_id_fkey"
            columns: ["menu_id"]
            isOneToOne: false
            referencedRelation: "saved_menus"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_events: {
        Row: {
          anon_session_id: string | null
          app_version: string
          event_type: string
          id: string
          menu_id: string | null
          occurred_at: string
          props: NonNullable<Json>
          source: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          anon_session_id?: string | null
          app_version: string
          event_type: string
          id?: string
          menu_id?: string | null
          occurred_at?: string
          props?: NonNullable<Json>
          source: string
          user_id?: string | null
        }
        Update: {
          anon_session_id?: string | null
          app_version?: string
          event_type?: string
          id?: string
          menu_id?: string | null
          occurred_at?: string
          props?: NonNullable<Json>
          source?: string
          user_id?: string | null
        }
        Relationships: []
      }
      menu_feedback: {
        Row: {
          created_at: string
          id: string
          menu_id: string
          other_text: string | null
          rating: string
          reason: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          menu_id: string
          other_text?: string | null
          rating: string
          reason?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          menu_id?: string
          other_text?: string | null
          rating?: string
          reason?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_feedback_menu_id_fkey"
            columns: ["menu_id"]
            isOneToOne: false
            referencedRelation: "saved_menus"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_purchases: {
        Row: {
          amount_cents: number
          created_at: string
          currency: string
          had_active_subscription_at_purchase: boolean | null
          id: string
          menu_id: string | null
          menu_title_snapshot: string | null
          provider: string
          provider_payment_ref: string | null
          provider_session_id: string
          purchased_at: string | null
          refund_id: string | null
          refund_reason: string | null
          refunded_amount_cents: number | null
          refunded_at: string | null
          settings_version: string | null
          status: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number
          created_at?: string
          currency?: string
          had_active_subscription_at_purchase?: boolean | null
          id?: string
          menu_id?: string | null
          menu_title_snapshot?: string | null
          provider?: string
          provider_payment_ref?: string | null
          provider_session_id: string
          purchased_at?: string | null
          refund_id?: string | null
          refund_reason?: string | null
          refunded_amount_cents?: number | null
          refunded_at?: string | null
          settings_version?: string | null
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          amount_cents?: number
          created_at?: string
          currency?: string
          had_active_subscription_at_purchase?: boolean | null
          id?: string
          menu_id?: string | null
          menu_title_snapshot?: string | null
          provider?: string
          provider_payment_ref?: string | null
          provider_session_id?: string
          purchased_at?: string | null
          refund_id?: string | null
          refund_reason?: string | null
          refunded_amount_cents?: number | null
          refunded_at?: string | null
          settings_version?: string | null
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "menu_purchases_menu_id_fkey"
            columns: ["menu_id"]
            isOneToOne: false
            referencedRelation: "saved_menus"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_recipes: {
        Row: {
          dish_index: number
          menu_id: string
          recipe: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          dish_index: number
          menu_id: string
          recipe?: NonNullable<Json>
        }
        Update: {
          dish_index?: number
          menu_id?: string
          recipe?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "menu_recipes_menu_id_fkey"
            columns: ["menu_id"]
            isOneToOne: false
            referencedRelation: "saved_menus"
            referencedColumns: ["id"]
          },
        ]
      }
      option_catalog: {
        Row: {
          kind: string
          notes: string
          option_id: string
          sort_order: number
          status: string
          tier_required: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          kind: string
          notes?: string
          option_id: string
          sort_order?: number
          status?: string
          tier_required: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          kind?: string
          notes?: string
          option_id?: string
          sort_order?: number
          status?: string
          tier_required?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      option_policy_versions: {
        Row: {
          catalog_snapshot: NonNullable<Json>
          created_at: string
          created_by: string | null
          policy: NonNullable<Json>
          reason: string
          rolled_back_from: number | null
          version: number
        }
        ComputedFields: never
        Insert: {
          catalog_snapshot: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          policy: NonNullable<Json>
          reason?: string
          rolled_back_from?: number | null
          version?: never
        }
        Update: {
          catalog_snapshot?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          policy?: NonNullable<Json>
          reason?: string
          rolled_back_from?: number | null
          version?: never
        }
        Relationships: [
          {
            foreignKeyName: "option_policy_versions_rolled_back_from_fkey"
            columns: ["rolled_back_from"]
            isOneToOne: false
            referencedRelation: "option_policy_current"
            referencedColumns: ["version"]
          },
          {
            foreignKeyName: "option_policy_versions_rolled_back_from_fkey"
            columns: ["rolled_back_from"]
            isOneToOne: false
            referencedRelation: "option_policy_versions"
            referencedColumns: ["version"]
          },
        ]
      }
      payment_contexts: {
        Row: {
          billing_cycle: string | null
          created_at: string
          expires_at: string
          id: string
          intended_action: string
          menu_id: string | null
          tier_selection: string | null
          used_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          billing_cycle?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          intended_action: string
          menu_id?: string | null
          tier_selection?: string | null
          used_at?: string | null
          user_id: string
        }
        Update: {
          billing_cycle?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          intended_action?: string
          menu_id?: string | null
          tier_selection?: string | null
          used_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_contexts_menu_id_fkey"
            columns: ["menu_id"]
            isOneToOne: false
            referencedRelation: "saved_menus"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_customers: {
        Row: {
          created_at: string
          id: string
          livemode: boolean
          provider: string
          provider_customer_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          livemode?: boolean
          provider: string
          provider_customer_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          livemode?: boolean
          provider?: string
          provider_customer_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_customers_provider_fkey"
            columns: ["provider"]
            isOneToOne: false
            referencedRelation: "payment_providers"
            referencedColumns: ["provider"]
          },
        ]
      }
      payment_events: {
        Row: {
          attempts: number
          correlation_id: string | null
          created_at: string
          followups: NonNullable<Json>
          id: string
          last_error: string | null
          livemode: boolean
          normalized: NonNullable<Json>
          processed_at: string | null
          provider: string
          provider_event_id: string
          raw: Json | null
          raw_purge_after: string
          received_at: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          correlation_id?: string | null
          created_at?: string
          followups?: NonNullable<Json>
          id?: string
          last_error?: string | null
          livemode: boolean
          normalized?: NonNullable<Json>
          processed_at?: string | null
          provider: string
          provider_event_id: string
          raw?: Json | null
          raw_purge_after?: string
          received_at?: string
          status?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          correlation_id?: string | null
          created_at?: string
          followups?: NonNullable<Json>
          id?: string
          last_error?: string | null
          livemode?: boolean
          normalized?: NonNullable<Json>
          processed_at?: string | null
          provider?: string
          provider_event_id?: string
          raw?: Json | null
          raw_purge_after?: string
          received_at?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_events_provider_fkey"
            columns: ["provider"]
            isOneToOne: false
            referencedRelation: "payment_providers"
            referencedColumns: ["provider"]
          },
        ]
      }
      payment_providers: {
        Row: {
          capabilities: string[]
          created_at: string
          display_name: string
          enabled: boolean
          mode: string
          provider: string
          public_config: NonNullable<Json>
          retired: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          capabilities?: string[]
          created_at?: string
          display_name: string
          enabled?: boolean
          mode?: string
          provider: string
          public_config?: NonNullable<Json>
          retired?: boolean
          updated_at?: string
        }
        Update: {
          capabilities?: string[]
          created_at?: string
          display_name?: string
          enabled?: boolean
          mode?: string
          provider?: string
          public_config?: NonNullable<Json>
          retired?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      payment_refunds: {
        Row: {
          amount_cents: number
          created_at: string
          currency: string
          id: string
          livemode: boolean
          occurred_at: string
          payment_id: string
          provider: string
          reason: string | null
          refund_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          created_at?: string
          currency?: string
          id?: string
          livemode?: boolean
          occurred_at?: string
          payment_id: string
          provider: string
          reason?: string | null
          refund_id: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          currency?: string
          id?: string
          livemode?: boolean
          occurred_at?: string
          payment_id?: string
          provider?: string
          reason?: string | null
          refund_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_refunds_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_refunds_provider_fkey"
            columns: ["provider"]
            isOneToOne: false
            referencedRelation: "payment_providers"
            referencedColumns: ["provider"]
          },
        ]
      }
      payment_routes: {
        Row: {
          created_at: string
          currency: string
          enabled: boolean
          id: string
          kind: string
          priority: number
          provider: string
          region: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          currency?: string
          enabled?: boolean
          id?: string
          kind?: string
          priority: number
          provider: string
          region?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          currency?: string
          enabled?: boolean
          id?: string
          kind?: string
          priority?: number
          provider?: string
          region?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_routes_provider_fkey"
            columns: ["provider"]
            isOneToOne: false
            referencedRelation: "payment_providers"
            referencedColumns: ["provider"]
          },
        ]
      }
      payments: {
        Row: {
          amount_cents: number
          created_at: string
          currency: string
          had_active_subscription_at_purchase: boolean | null
          id: string
          kind: string
          livemode: boolean
          menu_id: string | null
          menu_title_snapshot: string | null
          paid_at: string | null
          provider: string
          provider_payment_ref: string | null
          provider_session_id: string | null
          provider_subscription_id: string | null
          receipt_url: string | null
          refund_id: string | null
          refund_reason: string | null
          refunded_amount_cents: number
          refunded_at: string | null
          status: string
          tax_cents: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          created_at?: string
          currency?: string
          had_active_subscription_at_purchase?: boolean | null
          id?: string
          kind: string
          livemode?: boolean
          menu_id?: string | null
          menu_title_snapshot?: string | null
          paid_at?: string | null
          provider: string
          provider_payment_ref?: string | null
          provider_session_id?: string | null
          provider_subscription_id?: string | null
          receipt_url?: string | null
          refund_id?: string | null
          refund_reason?: string | null
          refunded_amount_cents?: number
          refunded_at?: string | null
          status?: string
          tax_cents?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          currency?: string
          had_active_subscription_at_purchase?: boolean | null
          id?: string
          kind?: string
          livemode?: boolean
          menu_id?: string | null
          menu_title_snapshot?: string | null
          paid_at?: string | null
          provider?: string
          provider_payment_ref?: string | null
          provider_session_id?: string | null
          provider_subscription_id?: string | null
          receipt_url?: string | null
          refund_id?: string | null
          refund_reason?: string | null
          refunded_amount_cents?: number
          refunded_at?: string | null
          status?: string
          tax_cents?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_menu_id_fkey"
            columns: ["menu_id"]
            isOneToOne: false
            referencedRelation: "saved_menus"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_provider_fkey"
            columns: ["provider"]
            isOneToOne: false
            referencedRelation: "payment_providers"
            referencedColumns: ["provider"]
          },
        ]
      }
      pdf_export_log: {
        Row: {
          created_at: string
          export_key: string
          id: string
          menu_id: string
          menu_pass_at_export: boolean
          subscription_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          export_key: string
          id?: string
          menu_id: string
          menu_pass_at_export: boolean
          subscription_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          export_key?: string
          id?: string
          menu_id?: string
          menu_pass_at_export?: boolean
          subscription_id?: string | null
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          cooking_methods: NonNullable<Json>
          created_at: string
          dietary_preferences: Json | null
          display_name: string | null
          email: string
          first_waitlist_submitted_at: string | null
          id: string
          subscription_end_notice_dismissed: string | null
          updated_at: string
          user_id: string
          waitlist_intent: string[] | null
          waitlist_status: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          cooking_methods?: NonNullable<Json>
          created_at?: string
          dietary_preferences?: Json | null
          display_name?: string | null
          email: string
          first_waitlist_submitted_at?: string | null
          id?: string
          subscription_end_notice_dismissed?: string | null
          updated_at?: string
          user_id: string
          waitlist_intent?: string[] | null
          waitlist_status?: string | null
        }
        Update: {
          avatar_url?: string | null
          cooking_methods?: NonNullable<Json>
          created_at?: string
          dietary_preferences?: Json | null
          display_name?: string | null
          email?: string
          first_waitlist_submitted_at?: string | null
          id?: string
          subscription_end_notice_dismissed?: string | null
          updated_at?: string
          user_id?: string
          waitlist_intent?: string[] | null
          waitlist_status?: string | null
        }
        Relationships: []
      }
      rate_limit_windows: {
        Row: {
          count: number
          created_at: string
          id: string
          key: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          count?: number
          created_at?: string
          id?: string
          key: string
          window_start: string
        }
        Update: {
          count?: number
          created_at?: string
          id?: string
          key?: string
          window_start?: string
        }
        Relationships: []
      }
      saved_menus: {
        Row: {
          budget: number
          carte_blanche_phrase: string
          carte_blanche_symbol: string | null
          created_at: string
          currency: string
          deleted_at: string | null
          diners: number
          dining_date: string
          generation_meta: NonNullable<Json>
          generation_request_id: string | null
          id: string
          input_data: NonNullable<Json>
          is_shared: boolean
          location: string
          menu_data: NonNullable<Json>
          menu_name: string
          purge_at: string | null
          source_menu_id: string | null
          status: Database["public"]["Enums"]["menu_status"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          budget: number
          carte_blanche_phrase: string
          carte_blanche_symbol?: string | null
          created_at?: string
          currency: string
          deleted_at?: string | null
          diners: number
          dining_date: string
          generation_meta?: NonNullable<Json>
          generation_request_id?: string | null
          id?: string
          input_data: NonNullable<Json>
          is_shared?: boolean
          location: string
          menu_data: NonNullable<Json>
          menu_name: string
          purge_at?: string | null
          source_menu_id?: string | null
          status?: Database["public"]["Enums"]["menu_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          budget?: number
          carte_blanche_phrase?: string
          carte_blanche_symbol?: string | null
          created_at?: string
          currency?: string
          deleted_at?: string | null
          diners?: number
          dining_date?: string
          generation_meta?: NonNullable<Json>
          generation_request_id?: string | null
          id?: string
          input_data?: NonNullable<Json>
          is_shared?: boolean
          location?: string
          menu_data?: NonNullable<Json>
          menu_name?: string
          purge_at?: string | null
          source_menu_id?: string | null
          status?: Database["public"]["Enums"]["menu_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      subscription_refunds: {
        Row: {
          amount_paid_cents: number
          amount_refunded_cents: number
          billing_cycle: string | null
          charge_id: string
          created_at: string
          currency: string
          invoice_id: string | null
          paid_at: string | null
          receipt_url: string | null
          refund_id: string | null
          refunded_at: string
          stripe_cancel_error: string | null
          stripe_cancel_status: string
          stripe_canceled_at: string | null
          stripe_customer_id: string | null
          stripe_subscription_id: string
          tier: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_paid_cents?: number
          amount_refunded_cents?: number
          billing_cycle?: string | null
          charge_id: string
          created_at?: string
          currency?: string
          invoice_id?: string | null
          paid_at?: string | null
          receipt_url?: string | null
          refund_id?: string | null
          refunded_at?: string
          stripe_cancel_error?: string | null
          stripe_cancel_status?: string
          stripe_canceled_at?: string | null
          stripe_customer_id?: string | null
          stripe_subscription_id: string
          tier?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          amount_paid_cents?: number
          amount_refunded_cents?: number
          billing_cycle?: string | null
          charge_id?: string
          created_at?: string
          currency?: string
          invoice_id?: string | null
          paid_at?: string | null
          receipt_url?: string | null
          refund_id?: string | null
          refunded_at?: string
          stripe_cancel_error?: string | null
          stripe_cancel_status?: string
          stripe_canceled_at?: string | null
          stripe_customer_id?: string | null
          stripe_subscription_id?: string
          tier?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      subscription_scheduled_changes: {
        Row: {
          applied_at: string | null
          claim_expires_at: string | null
          claim_owner: string | null
          claim_previous_status: string | null
          claim_sentinel: boolean
          claim_token: string | null
          claimed_at: string | null
          created_at: string
          effective_at: string
          from_price_id: string
          id: string
          last_error: string | null
          livemode: boolean
          provider: string
          provider_subscription_id: string
          status: string
          to_cycle: string
          to_price_id: string
          to_tier: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          applied_at?: string | null
          claim_expires_at?: string | null
          claim_owner?: string | null
          claim_previous_status?: string | null
          claim_sentinel?: boolean
          claim_token?: string | null
          claimed_at?: string | null
          created_at?: string
          effective_at: string
          from_price_id: string
          id?: string
          last_error?: string | null
          livemode: boolean
          provider: string
          provider_subscription_id: string
          status?: string
          to_cycle: string
          to_price_id: string
          to_tier: string
          user_id: string
        }
        Update: {
          applied_at?: string | null
          claim_expires_at?: string | null
          claim_owner?: string | null
          claim_previous_status?: string | null
          claim_sentinel?: boolean
          claim_token?: string | null
          claimed_at?: string | null
          created_at?: string
          effective_at?: string
          from_price_id?: string
          id?: string
          last_error?: string | null
          livemode?: boolean
          provider?: string
          provider_subscription_id?: string
          status?: string
          to_cycle?: string
          to_price_id?: string
          to_tier?: string
          user_id?: string
        }
        Relationships: []
      }
      subscription_starts: {
        Row: {
          created_at: string
          first_cycle_end: string
          first_paid_at: string
          stripe_subscription_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          first_cycle_end: string
          first_paid_at: string
          stripe_subscription_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          first_cycle_end?: string
          first_paid_at?: string
          stripe_subscription_id?: string
          user_id?: string
        }
        Relationships: []
      }
      subscriptions: {
        Row: {
          billing_cycle: Database["public"]["Enums"]["billing_cycle"] | null
          cancel_at: string | null
          cancel_at_period_end: boolean
          canceled_at: string | null
          created_at: string
          current_period_end: string | null
          current_period_start: string | null
          grace_period_end: string | null
          id: string
          last_payment_error: string | null
          payment_retry_count: number | null
          pdf_exports_at_cancel: number | null
          status: Database["public"]["Enums"]["subscription_status"]
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          tier: Database["public"]["Enums"]["subscription_tier"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          billing_cycle?: Database["public"]["Enums"]["billing_cycle"] | null
          cancel_at?: string | null
          cancel_at_period_end?: boolean
          canceled_at?: string | null
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          grace_period_end?: string | null
          id?: string
          last_payment_error?: string | null
          payment_retry_count?: number | null
          pdf_exports_at_cancel?: number | null
          status?: Database["public"]["Enums"]["subscription_status"]
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          tier?: Database["public"]["Enums"]["subscription_tier"]
          updated_at?: string
          user_id: string
        }
        Update: {
          billing_cycle?: Database["public"]["Enums"]["billing_cycle"] | null
          cancel_at?: string | null
          cancel_at_period_end?: boolean
          canceled_at?: string | null
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          grace_period_end?: string | null
          id?: string
          last_payment_error?: string | null
          payment_retry_count?: number | null
          pdf_exports_at_cancel?: number | null
          status?: Database["public"]["Enums"]["subscription_status"]
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          tier?: Database["public"]["Enums"]["subscription_tier"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      usage_counters: {
        Row: {
          created_at: string
          id: string
          total_saved_menus: number
          updated_at: string
          user_id: string
          week_start_date: string
          weekly_menus: number
          weekly_pdfs: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          total_saved_menus?: number
          updated_at?: string
          user_id: string
          week_start_date?: string
          weekly_menus?: number
          weekly_pdfs?: number
        }
        Update: {
          created_at?: string
          id?: string
          total_saved_menus?: number
          updated_at?: string
          user_id?: string
          week_start_date?: string
          weekly_menus?: number
          weekly_pdfs?: number
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: string
          user_id?: string
        }
        Relationships: []
      }
      waitlist_signups: {
        Row: {
          created_at: string
          email: string
          feature: string
          id: string
          source_menu_id: string | null
          source_page: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          feature: string
          id?: string
          source_menu_id?: string | null
          source_page?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          feature?: string
          id?: string
          source_menu_id?: string | null
          source_page?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      option_policy_current: {
        Row: {
          created_at: string | null
          policy: Json | null
          version: number | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      admin_feedback_quality_summary: {
        Args: { p_days?: number }
        Returns: {
          avg_latency_ms: number
          currency: string
          failure_reasons: Json
          generator_version: string
          locale: string
          model: string
          option_policy_version: string
          settings_version: string
          thumbs_down: number
          thumbs_up: number
          total_feedback: number
        }[]
      }
      admin_grant_entitlement: {
        Args: {
          p_duration_days?: number
          p_menu_id?: string
          p_reason?: string
          p_tier?: string
          p_type: string
          p_user_id: string
        }
        Returns: string
      }
      admin_list_pdf_exports: {
        Args: { p_limit?: number }
        Returns: {
          exported_at: string
          has_subscription: boolean
          menu_id_prefix: string
          menu_pass_at_export: boolean
        }[]
      }
      admin_refund_eligibility: {
        Args: { p_as_of?: string; p_email: string }
        Returns: Json
      }
      admin_revoke_entitlement: {
        Args: { p_entitlement_id: string; p_reason?: string }
        Returns: boolean
      }
      apply_payment_event: { Args: { p_event_id: string }; Returns: Json }
      auth_email_status: {
        Args: { p_email: string }
        Returns: {
          provider: string
          status: string
        }[]
      }
      begin_generation_request: {
        Args: {
          p_input_hash: string
          p_provenance: Json
          p_request: string
          p_user: string
        }
        Returns: Json
      }
      check_rate_limit: {
        Args: { p_key: string; p_max_count: number; p_window_seconds: number }
        Returns: {
          allowed: boolean
          current_count: number
          window_start: string
        }[]
      }
      cleanup_expired_payment_contexts: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      cleanup_expired_rate_limit_windows: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      cleanup_generation_requests: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      clone_shared_menu: { Args: { p_source: string }; Returns: string }
      consume_export_cleanup_code: {
        Args: { p_code: string }
        Returns: boolean
      }
      consume_usage_quota: {
        Args: { p_kind: string }
        Returns: {
          allowed: boolean
          quota: number
          tier: string
          used: number
        }[]
      }
      consume_usage_quota_for: {
        Args: { p_kind: string; p_user: string }
        Returns: {
          allowed: boolean
          quota: number
          tier: string
          used: number
        }[]
      }
      delete_payment_records_for: {
        Args: { p_user_id: string }
        Returns: undefined
      }
      delete_refund_records_for: { Args: { p_user: string }; Returns: number }
      dismiss_subscription_end_notice: {
        Args: { p_key: string }
        Returns: boolean
      }
      emit_menu_event: {
        Args: {
          p_app_version: string
          p_event_type: string
          p_menu_id: string
          p_props: Json
          p_user_id: string
        }
        Returns: string
      }
      ensure_account_rows: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      ensure_account_rows_for: { Args: { p_user: string }; Returns: undefined }
      ensure_usage_counters_exist: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      expire_stale_pending_payments: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      expire_stale_pending_purchases: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      fail_generation_request: {
        Args: { p_request: string; p_user: string }
        Returns: undefined
      }
      finish_generation_request: {
        Args: {
          p_input: Json
          p_latency: number
          p_overview: Json
          p_recipes: Json
          p_request: string
          p_user: string
        }
        Returns: Json
      }
      generation_pending_expiry_minutes: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      get_effective_limits: {
        Args: Record<PropertyKey, never>
        Returns: {
          can_view_full_recipes: boolean
          pdf_watermarked: boolean
          saved_menu_limit: number
          weekly_menu_limit: number
          weekly_pdf_limit: number
        }[]
      }
      get_public_catalog: {
        Args: { p_currency?: string; p_livemode?: boolean }
        Returns: {
          amount_cents: number
          currency: string
          cycle: string
          presentation_type: string
          product_key: string
        }[]
      }
      get_shared_menu: {
        Args: { p_menu_id: string }
        Returns: {
          budget: number
          carte_blanche_phrase: string
          carte_blanche_symbol: string
          created_at: string
          currency: string
          diners: number
          dining_date: string
          id: string
          input_data: Json
          is_owner: boolean
          location: string
          menu_data: Json
          menu_name: string
          status: string
          updated_at: string
        }[]
      }
      get_shared_menu_for: {
        Args: { p_menu_id: string; p_viewer?: string }
        Returns: {
          budget: number
          carte_blanche_phrase: string
          carte_blanche_symbol: string
          created_at: string
          currency: string
          diners: number
          dining_date: string
          id: string
          input_data: Json
          is_owner: boolean
          location: string
          menu_data: Json
          menu_name: string
          status: string
          updated_at: string
        }[]
      }
      get_stripe_billing_config: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_tier_limits: {
        Args: { p_tier: Database["public"]["Enums"]["subscription_tier"] }
        Returns: {
          can_view_full_recipes: boolean
          pdf_watermarked: boolean
          saved_menu_limit: number
          weekly_menu_limit: number
          weekly_pdf_limit: number
        }[]
      }
      has_role: { Args: { check_role: string }; Returns: boolean }
      ingest_payment_event: {
        Args: {
          p_livemode: boolean
          p_normalized?: Json
          p_provider: string
          p_provider_event_id: string
          p_raw: Json
        }
        Returns: {
          event_id: string
          event_status: string
          is_new: boolean
        }[]
      }
      issue_export_cleanup_code: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      log_pdf_export: {
        Args: {
          p_export_key: string
          p_menu: string
          p_menu_pass: boolean
          p_user: string
        }
        Returns: boolean
      }
      my_refund_eligibility: { Args: Record<PropertyKey, never>; Returns: Json }
      persist_generated_menu: {
        Args: {
          p_input: Json
          p_overview: Json
          p_recipes: Json
          p_user: string
        }
        Returns: Json
      }
      publish_option_policy: {
        Args: { p_reason: string; p_rollback?: number }
        Returns: number
      }
      purge_deleted_menus: {
        Args: Record<PropertyKey, never>
        Returns: {
          ids: string[]
          purged_count: number
        }[]
      }
      purge_payment_event_payloads: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      record_subscription_start: {
        Args: {
          p_period_end: string
          p_period_start: string
          p_started_at: string
          p_subscription: string
          p_user: string
        }
        Returns: boolean
      }
      refund_eligibility_for: {
        Args: { p_as_of: string; p_user: string }
        Returns: Json
      }
      refund_generation_quota: {
        Args: { p_request: string; p_user: string }
        Returns: boolean
      }
      reset_weekly_counters_if_needed: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      resolve_checkout_route: {
        Args: {
          p_currency?: string
          p_cycle?: string
          p_kind: string
          p_livemode?: boolean
          p_region?: string
          p_user_id: string
        }
        Returns: {
          amount_cents: number
          currency: string
          cycle: string
          presentation_type: string
          product_key: string
          provider: string
          provider_price_id: string
          provider_product_id: string
        }[]
      }
      restore_saved_menu: { Args: { p_menu: string }; Returns: Json }
      retry_failed_payment_events: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      rollback_option_policy: {
        Args: {
          p_expected_version: number
          p_reason: string
          p_version: number
        }
        Returns: number
      }
      rollback_setting: {
        Args: {
          p_expected_version: number
          p_history_id: number
          p_reason: string
        }
        Returns: {
          affects: string[]
          audit_only: boolean
          constraints: NonNullable<Json>
          description: NonNullable<Json>
          group_name: string
          is_public: boolean
          key: string
          updated_at: string
          updated_by: string | null
          value: NonNullable<Json>
          value_type: string
          version: number
        }
        SetofOptions: {
          from: "*"
          to: "app_settings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_menu_shared: { Args: { p_menu: string }; Returns: boolean }
      set_menu_unshared: { Args: { p_menu: string }; Returns: boolean }
      sync_subscription_price: {
        Args: {
          p_cycle: string
          p_new_price_cents: number
          p_new_price_id: string
          p_reason: string
          p_tier: string
        }
        Returns: Json
      }
      update_option: {
        Args: {
          p_expected_version: number
          p_option_id: string
          p_reason: string
          p_status: string
          p_tier: string
        }
        Returns: number
      }
      update_setting: {
        Args: {
          p_expected_version: number
          p_key: string
          p_new_value: Json
          p_override_subscribers?: boolean
          p_reason: string
          p_rollback_from?: number
        }
        Returns: {
          affects: string[]
          audit_only: boolean
          constraints: NonNullable<Json>
          description: NonNullable<Json>
          group_name: string
          is_public: boolean
          key: string
          updated_at: string
          updated_by: string | null
          value: NonNullable<Json>
          value_type: string
          version: number
        }
        SetofOptions: {
          from: "*"
          to: "app_settings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      use_pdf_export_for: {
        Args: {
          p_consume: boolean
          p_export_key: string
          p_menu: string
          p_menu_pass: boolean
          p_user: string
        }
        Returns: {
          allowed: boolean
          logged: boolean
          quota: number
          tier: string
          used: number
        }[]
      }
      validate_setting_value: {
        Args: { p_constraints: Json; p_type: string; p_value: Json }
        Returns: undefined
      }
    }
    Enums: {
      billing_cycle: "monthly" | "annual"
      menu_status: "draft" | "saved" | "deleted"
      subscription_status: "active" | "past_due" | "canceled" | "trialing"
      subscription_tier: "free" | "home_chef" | "pro_host"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      billing_cycle: ["monthly", "annual"],
      menu_status: ["draft", "saved", "deleted"],
      subscription_status: ["active", "past_due", "canceled", "trialing"],
      subscription_tier: ["free", "home_chef", "pro_host"],
    },
  },
} as const
