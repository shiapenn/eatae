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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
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
      profiles: {
        Row: {
          avatar_url: string | null
          cooking_methods: Json
          created_at: string
          dietary_preferences: Json | null
          display_name: string | null
          email: string
          first_waitlist_submitted_at: string | null
          id: string
          updated_at: string
          user_id: string
          waitlist_intent: string[] | null
          waitlist_status: string | null
        }
        Insert: {
          avatar_url?: string | null
          cooking_methods?: Json
          created_at?: string
          dietary_preferences?: Json | null
          display_name?: string | null
          email: string
          first_waitlist_submitted_at?: string | null
          id?: string
          updated_at?: string
          user_id: string
          waitlist_intent?: string[] | null
          waitlist_status?: string | null
        }
        Update: {
          avatar_url?: string | null
          cooking_methods?: Json
          created_at?: string
          dietary_preferences?: Json | null
          display_name?: string | null
          email?: string
          first_waitlist_submitted_at?: string | null
          id?: string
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
          diners: number
          dining_date: string
          id: string
          input_data: Json
          location: string
          menu_data: Json
          menu_name: string
          status: Database["public"]["Enums"]["menu_status"]
          updated_at: string
          user_id: string | null
        }
        Insert: {
          budget: number
          carte_blanche_phrase: string
          carte_blanche_symbol?: string | null
          created_at?: string
          currency: string
          diners: number
          dining_date: string
          id?: string
          input_data: Json
          location: string
          menu_data: Json
          menu_name: string
          status?: Database["public"]["Enums"]["menu_status"]
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          budget?: number
          carte_blanche_phrase?: string
          carte_blanche_symbol?: string | null
          created_at?: string
          currency?: string
          diners?: number
          dining_date?: string
          id?: string
          input_data?: Json
          location?: string
          menu_data?: Json
          menu_name?: string
          status?: Database["public"]["Enums"]["menu_status"]
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      subscriptions: {
        Row: {
          billing_cycle: Database["public"]["Enums"]["billing_cycle"] | null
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
        Insert: {
          billing_cycle?: Database["public"]["Enums"]["billing_cycle"] | null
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
      [_ in never]: never
    }
    Functions: {
      check_rate_limit: {
        Args: { p_key: string; p_max_count: number; p_window_seconds: number }
        Returns: {
          allowed: boolean
          current_count: number
          window_start: string
        }[]
      }
      cleanup_expired_payment_contexts: { Args: never; Returns: undefined }
      cleanup_expired_rate_limit_windows: { Args: never; Returns: undefined }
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
      ensure_usage_counters_exist: { Args: never; Returns: undefined }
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
      reset_weekly_counters_if_needed: { Args: never; Returns: undefined }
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
