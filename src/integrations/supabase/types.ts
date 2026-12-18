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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      agency_announcements: {
        Row: {
          action: string
          body: string
          created_at: string
          email_report: Json | null
          email_started_at: string | null
          id: string
          published_at: string | null
          published_by: string | null
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          action?: string
          body: string
          created_at?: string
          email_report?: Json | null
          email_started_at?: string | null
          id?: string
          published_at?: string | null
          published_by?: string | null
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          action?: string
          body?: string
          created_at?: string
          email_report?: Json | null
          email_started_at?: string | null
          id?: string
          published_at?: string | null
          published_by?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      agency_menu_ai_credentials: {
        Row: {
          api_key: string
          id: string
          last_fallback_at: string | null
          last_fallback_reason: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          api_key: string
          id: string
          last_fallback_at?: string | null
          last_fallback_reason?: string | null
          updated_at?: string
        }
        Update: {
          api_key?: string
          id?: string
          last_fallback_at?: string | null
          last_fallback_reason?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      agency_settings: {
        Row: {
          key: string
          updated_at: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          value: NonNullable<Json>
        }
        Update: {
          key?: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      announcement_reads: {
        Row: {
          announcement_id: string
          read_at: string
          restaurant_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          announcement_id: string
          read_at?: string
          restaurant_id: string
          user_id: string
        }
        Update: {
          announcement_id?: string
          read_at?: string
          restaurant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "announcement_reads_announcement_id_fkey"
            columns: ["announcement_id"]
            isOneToOne: false
            referencedRelation: "agency_announcements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcement_reads_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      app_releases: {
        Row: {
          app_key: string
          created_at: string
          created_by: string | null
          id: string
          notes: string
          published: boolean
          size_bytes: number
          storage_path: string
          version: string
        }
        ComputedFields: never
        Insert: {
          app_key: string
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string
          published?: boolean
          size_bytes?: number
          storage_path: string
          version: string
        }
        Update: {
          app_key?: string
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string
          published?: boolean
          size_bytes?: number
          storage_path?: string
          version?: string
        }
        Relationships: []
      }
      campaign_templates: {
        Row: {
          body: string
          created_at: string
          created_by: string
          id: string
          name: string
          offer: NonNullable<Json>
          source_restaurant_id: string | null
          subject: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          created_by: string
          id?: string
          name: string
          offer: NonNullable<Json>
          source_restaurant_id?: string | null
          subject: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string
          id?: string
          name?: string
          offer?: NonNullable<Json>
          source_restaurant_id?: string | null
          subject?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_templates_source_restaurant_id_fkey"
            columns: ["source_restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      cart_sessions: {
        Row: {
          cart_items: NonNullable<Json>
          cart_total: number
          channel: string
          created_at: string
          current_step: string
          exit_page: string | null
          last_active_at: string
          max_step: number
          order_id: string | null
          restaurant_id: string
          session_id: string
          traffic_source: string | null
        }
        ComputedFields: never
        Insert: {
          cart_items?: NonNullable<Json>
          cart_total?: number
          channel?: string
          created_at?: string
          current_step?: string
          exit_page?: string | null
          last_active_at?: string
          max_step?: number
          order_id?: string | null
          restaurant_id: string
          session_id: string
          traffic_source?: string | null
        }
        Update: {
          cart_items?: NonNullable<Json>
          cart_total?: number
          channel?: string
          created_at?: string
          current_step?: string
          exit_page?: string | null
          last_active_at?: string
          max_step?: number
          order_id?: string | null
          restaurant_id?: string
          session_id?: string
          traffic_source?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cart_sessions_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_announcement_waves: {
        Row: {
          announcement_id: string
          error: string | null
          pending_emails: string[]
          restaurant_id: string
          sent: number
          sent_emails: string[]
          state: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          announcement_id: string
          error?: string | null
          pending_emails?: string[]
          restaurant_id: string
          sent?: number
          sent_emails?: string[]
          state?: string
          updated_at?: string
        }
        Update: {
          announcement_id?: string
          error?: string | null
          pending_emails?: string[]
          restaurant_id?: string
          sent?: number
          sent_emails?: string[]
          state?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_announcement_waves_announcement_id_fkey"
            columns: ["announcement_id"]
            isOneToOne: false
            referencedRelation: "customer_announcements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_announcement_waves_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_announcements: {
        Row: {
          body: string
          created_at: string
          id: string
          published_at: string | null
          published_by: string | null
          required_feature: string | null
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: string
          published_at?: string | null
          published_by?: string | null
          required_feature?: string | null
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          published_at?: string | null
          published_by?: string | null
          required_feature?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      display_screens: {
        Row: {
          created_at: string
          id: string
          name: string
          promo_text: string
          restaurant_id: string
          revoked_at: string | null
          theme: string
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          promo_text?: string
          restaurant_id: string
          revoked_at?: string | null
          theme?: string
          token_hash: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          promo_text?: string
          restaurant_id?: string
          revoked_at?: string | null
          theme?: string
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "display_screens_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_agent_mailboxes: {
        Row: {
          address: string
          created_at: string
          restaurant_id: string | null
        }
        ComputedFields: never
        Insert: {
          address: string
          created_at?: string
          restaurant_id?: string | null
        }
        Update: {
          address?: string
          created_at?: string
          restaurant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invoice_agent_mailboxes_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_agent_messages: {
        Row: {
          category: string
          created_at: string
          from_email: string
          from_name: string
          gmail_message_id: string
          id: string
          mailbox: string
          order_ids: string[]
          reason: string
          received_at: string | null
          replied_at: string | null
          resolved_at: string | null
          resolved_by: string | null
          restaurant_id: string | null
          snippet: string
          status: string
          subject: string
          thread_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          from_email?: string
          from_name?: string
          gmail_message_id: string
          id?: string
          mailbox?: string
          order_ids?: string[]
          reason?: string
          received_at?: string | null
          replied_at?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          restaurant_id?: string | null
          snippet?: string
          status?: string
          subject?: string
          thread_id: string
        }
        Update: {
          category?: string
          created_at?: string
          from_email?: string
          from_name?: string
          gmail_message_id?: string
          id?: string
          mailbox?: string
          order_ids?: string[]
          reason?: string
          received_at?: string | null
          replied_at?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          restaurant_id?: string | null
          snippet?: string
          status?: string
          subject?: string
          thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoice_agent_messages_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_agent_settings: {
        Row: {
          enabled: boolean
          id: boolean
          last_run_at: string | null
          last_run_report: Json | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          id?: boolean
          last_run_at?: string | null
          last_run_report?: Json | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          enabled?: boolean
          id?: boolean
          last_run_at?: string | null
          last_run_report?: Json | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      kiosk_activation_audit: {
        Row: {
          active: boolean
          actor_email: string | null
          actor_user_id: string | null
          id: string
          kiosk_id: string
          kiosk_label: string
          occurred_at: string
          restaurant_id: string
          restaurant_name: string
        }
        ComputedFields: never
        Insert: {
          active: boolean
          actor_email?: string | null
          actor_user_id?: string | null
          id?: string
          kiosk_id: string
          kiosk_label: string
          occurred_at?: string
          restaurant_id: string
          restaurant_name: string
        }
        Update: {
          active?: boolean
          actor_email?: string | null
          actor_user_id?: string | null
          id?: string
          kiosk_id?: string
          kiosk_label?: string
          occurred_at?: string
          restaurant_id?: string
          restaurant_name?: string
        }
        Relationships: []
      }
      kiosk_license_billing: {
        Row: {
          amount_ht_cents: number
          created_at: string
          due_on: string | null
          ends_on: string
          id: string
          invoice_reference: string
          license_id: string
          notes: string
          paid_on: string | null
          starts_on: string
          status: string
          updated_at: string
          updated_by: string
        }
        ComputedFields: never
        Insert: {
          amount_ht_cents?: number
          created_at?: string
          due_on?: string | null
          ends_on: string
          id?: string
          invoice_reference?: string
          license_id: string
          notes?: string
          paid_on?: string | null
          starts_on: string
          status?: string
          updated_at?: string
          updated_by: string
        }
        Update: {
          amount_ht_cents?: number
          created_at?: string
          due_on?: string | null
          ends_on?: string
          id?: string
          invoice_reference?: string
          license_id?: string
          notes?: string
          paid_on?: string | null
          starts_on?: string
          status?: string
          updated_at?: string
          updated_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "kiosk_license_billing_license_id_fkey"
            columns: ["license_id"]
            isOneToOne: false
            referencedRelation: "kiosk_licenses"
            referencedColumns: ["id"]
          },
        ]
      }
      kiosk_licenses: {
        Row: {
          archived_at: string | null
          ends_on: string
          id: string
          kiosk_id: string
          label: string
          notes: string
          restaurant_id: string
          starts_on: string
          status: string
          updated_at: string
          updated_by: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          ends_on: string
          id?: string
          kiosk_id: string
          label?: string
          notes?: string
          restaurant_id: string
          starts_on: string
          status?: string
          updated_at?: string
          updated_by: string
        }
        Update: {
          archived_at?: string | null
          ends_on?: string
          id?: string
          kiosk_id?: string
          label?: string
          notes?: string
          restaurant_id?: string
          starts_on?: string
          status?: string
          updated_at?: string
          updated_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "kiosk_licenses_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      kiosk_pin_attempts: {
        Row: {
          attempts: number
          caller_key: string
          window_started_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          caller_key: string
          window_started_at?: string
        }
        Update: {
          attempts?: number
          caller_key?: string
          window_started_at?: string
        }
        Relationships: []
      }
      kitchen_access_sessions: {
        Row: {
          expires_at: string
          pin_hash: string
          restaurant_id: string
          session_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          expires_at: string
          pin_hash: string
          restaurant_id: string
          session_id: string
          user_id: string
        }
        Update: {
          expires_at?: string
          pin_hash?: string
          restaurant_id?: string
          session_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "kitchen_access_sessions_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      loyalty_accounts: {
        Row: {
          balance: number
          card_token_hash: string | null
          consent_at: string
          created_at: string
          email: string | null
          id: string
          last_activity_at: string
          link_sent_at: string | null
          name: string | null
          phone_key: string
          restaurant_id: string
        }
        ComputedFields: never
        Insert: {
          balance?: number
          card_token_hash?: string | null
          consent_at?: string
          created_at?: string
          email?: string | null
          id?: string
          last_activity_at?: string
          link_sent_at?: string | null
          name?: string | null
          phone_key: string
          restaurant_id: string
        }
        Update: {
          balance?: number
          card_token_hash?: string | null
          consent_at?: string
          created_at?: string
          email?: string | null
          id?: string
          last_activity_at?: string
          link_sent_at?: string | null
          name?: string | null
          phone_key?: string
          restaurant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "loyalty_accounts_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      loyalty_cards: {
        Row: {
          account_id: string
          created_at: string
          id: string
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          created_at?: string
          id?: string
          token_hash: string
        }
        Update: {
          account_id?: string
          created_at?: string
          id?: string
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "loyalty_cards_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "loyalty_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      loyalty_ledger: {
        Row: {
          account_id: string
          actor_id: string | null
          created_at: string
          id: string
          kind: string
          note: string
          order_id: string | null
          points: number
          ref: string
          restaurant_id: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          actor_id?: string | null
          created_at?: string
          id?: string
          kind: string
          note?: string
          order_id?: string | null
          points: number
          ref?: string
          restaurant_id: string
        }
        Update: {
          account_id?: string
          actor_id?: string | null
          created_at?: string
          id?: string
          kind?: string
          note?: string
          order_id?: string | null
          points?: number
          ref?: string
          restaurant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "loyalty_ledger_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "loyalty_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loyalty_ledger_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_stock: {
        Row: {
          item_id: string
          restaurant_id: string
          sold_out: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          item_id: string
          restaurant_id: string
          sold_out?: boolean
          updated_at?: string
        }
        Update: {
          item_id?: string
          restaurant_id?: string
          sold_out?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_stock_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_structure_templates: {
        Row: {
          id: string
          name: string
          restaurant_id: string
          structure: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          name: string
          restaurant_id: string
          structure?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          id?: string
          name?: string
          restaurant_id?: string
          structure?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_structure_templates_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: true
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      option_groups: {
        Row: {
          created_at: string
          id: string
          is_required: boolean
          max_selection: number
          min_selection: number
          name: string
          restaurant_id: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_required?: boolean
          max_selection?: number
          min_selection?: number
          name: string
          restaurant_id: string
          sort_order?: number
        }
        Update: {
          created_at?: string
          id?: string
          is_required?: boolean
          max_selection?: number
          min_selection?: number
          name?: string
          restaurant_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "option_groups_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      option_items: {
        Row: {
          created_at: string
          group_id: string
          id: string
          is_available: boolean
          name: string
          price: number
          restaurant_id: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          group_id: string
          id?: string
          is_available?: boolean
          name: string
          price?: number
          restaurant_id: string
          sort_order?: number
        }
        Update: {
          created_at?: string
          group_id?: string
          id?: string
          is_available?: boolean
          name?: string
          price?: number
          restaurant_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "option_items_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "option_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "option_items_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      order_expiration_jobs: {
        Row: {
          accept_deadline: string
          created_at: string
          order_id: string
          token: string
        }
        ComputedFields: never
        Insert: {
          accept_deadline: string
          created_at?: string
          order_id: string
          token?: string
        }
        Update: {
          accept_deadline?: string
          created_at?: string
          order_id?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_expiration_jobs_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_notification_deliveries: {
        Row: {
          created_at: string
          id: string
          order_id: string
          recipient_email: string
          state: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          order_id: string
          recipient_email: string
          state?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          order_id?: string
          recipient_email?: string
          state?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_notification_deliveries_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_print_logs: {
        Row: {
          auto: boolean
          created_at: string
          id: string
          kinds: string
          order_id: string
          reprint: boolean
          restaurant_id: string
          status: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          auto?: boolean
          created_at?: string
          id?: string
          kinds: string
          order_id: string
          reprint?: boolean
          restaurant_id: string
          status: string
          user_id?: string | null
        }
        Update: {
          auto?: boolean
          created_at?: string
          id?: string
          kinds?: string
          order_id?: string
          reprint?: boolean
          restaurant_id?: string
          status?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "order_print_logs_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_print_logs_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      order_refunds: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          credit_note_number: string
          data: NonNullable<Json>
          id: string
          idempotency_key: string
          order_id: string
          payment_provider: string
          provider_refund_id: string | null
          reason: string
          restaurant_id: string
          seq: number
          year: number
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          credit_note_number: string
          data: NonNullable<Json>
          id?: string
          idempotency_key: string
          order_id: string
          payment_provider: string
          provider_refund_id?: string | null
          reason: string
          restaurant_id: string
          seq: number
          year: number
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          credit_note_number?: string
          data?: NonNullable<Json>
          id?: string
          idempotency_key?: string
          order_id?: string
          payment_provider?: string
          provider_refund_id?: string | null
          reason?: string
          restaurant_id?: string
          seq?: number
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "order_refunds_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_refunds_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          accept_deadline: string | null
          address: string | null
          asap: boolean
          billing: Json | null
          cgv_accepted_at: string | null
          cgv_version: string | null
          city: string | null
          confirmation_email_at: string | null
          courier_at: string | null
          courier_name: string | null
          courier_status: string | null
          created_at: string
          currency: string
          customer_name: string
          delivery_fee: number
          delivery_lat: number | null
          delivery_lng: number | null
          discount: number
          driver_id: string | null
          email: string | null
          first_name: string | null
          id: string
          invoice_code: string
          invoice_link_email_at: string | null
          is_test: boolean
          items: NonNullable<Json>
          last_name: string | null
          loyalty_account_id: string | null
          loyalty_discount: number
          loyalty_points_used: number
          missed_at: string | null
          missed_processed_at: string | null
          mode: string
          notes: string | null
          order_number: number
          payment_method: string
          payment_ref: string | null
          payment_status: string
          phone: string
          platform_fee: number
          pos_created_by: string | null
          pos_discount: Json | null
          pos_error: string | null
          pos_fiscal_hash: string | null
          pos_payments: Json | null
          pos_receipt_number: number | null
          pos_ref: string | null
          pos_request_id: string | null
          pos_session_id: string | null
          pos_status: string | null
          pos_synced_at: string | null
          pos_tender: Json | null
          pos_vat: Json | null
          postal_code: string | null
          promo_code: string | null
          qr_mode: string | null
          received_email_at: string | null
          refund_status: string
          refunded_amount: number
          restaurant_email_at: string | null
          restaurant_id: string
          room_label: string | null
          service_fee: number
          slot: string
          source: string
          source_ref: string | null
          status: string
          subtotal: number
          table_label: string | null
          test_created_at: string | null
          test_created_by: string | null
          total: number
          updated_at: string
          zone_name: string | null
        }
        ComputedFields: never
        Insert: {
          accept_deadline?: string | null
          address?: string | null
          asap?: boolean
          billing?: Json | null
          cgv_accepted_at?: string | null
          cgv_version?: string | null
          city?: string | null
          confirmation_email_at?: string | null
          courier_at?: string | null
          courier_name?: string | null
          courier_status?: string | null
          created_at?: string
          currency?: string
          customer_name: string
          delivery_fee?: number
          delivery_lat?: number | null
          delivery_lng?: number | null
          discount?: number
          driver_id?: string | null
          email?: string | null
          first_name?: string | null
          id?: string
          invoice_code?: string
          invoice_link_email_at?: string | null
          is_test?: boolean
          items: NonNullable<Json>
          last_name?: string | null
          loyalty_account_id?: string | null
          loyalty_discount?: number
          loyalty_points_used?: number
          missed_at?: string | null
          missed_processed_at?: string | null
          mode: string
          notes?: string | null
          order_number?: number
          payment_method: string
          payment_ref?: string | null
          payment_status?: string
          phone: string
          platform_fee?: number
          pos_created_by?: string | null
          pos_discount?: Json | null
          pos_error?: string | null
          pos_fiscal_hash?: string | null
          pos_payments?: Json | null
          pos_receipt_number?: number | null
          pos_ref?: string | null
          pos_request_id?: string | null
          pos_session_id?: string | null
          pos_status?: string | null
          pos_synced_at?: string | null
          pos_tender?: Json | null
          pos_vat?: Json | null
          postal_code?: string | null
          promo_code?: string | null
          qr_mode?: string | null
          received_email_at?: string | null
          refund_status?: string
          refunded_amount?: number
          restaurant_email_at?: string | null
          restaurant_id: string
          room_label?: string | null
          service_fee?: number
          slot: string
          source?: string
          source_ref?: string | null
          status?: string
          subtotal: number
          table_label?: string | null
          test_created_at?: string | null
          test_created_by?: string | null
          total: number
          updated_at?: string
          zone_name?: string | null
        }
        Update: {
          accept_deadline?: string | null
          address?: string | null
          asap?: boolean
          billing?: Json | null
          cgv_accepted_at?: string | null
          cgv_version?: string | null
          city?: string | null
          confirmation_email_at?: string | null
          courier_at?: string | null
          courier_name?: string | null
          courier_status?: string | null
          created_at?: string
          currency?: string
          customer_name?: string
          delivery_fee?: number
          delivery_lat?: number | null
          delivery_lng?: number | null
          discount?: number
          driver_id?: string | null
          email?: string | null
          first_name?: string | null
          id?: string
          invoice_code?: string
          invoice_link_email_at?: string | null
          is_test?: boolean
          items?: NonNullable<Json>
          last_name?: string | null
          loyalty_account_id?: string | null
          loyalty_discount?: number
          loyalty_points_used?: number
          missed_at?: string | null
          missed_processed_at?: string | null
          mode?: string
          notes?: string | null
          order_number?: number
          payment_method?: string
          payment_ref?: string | null
          payment_status?: string
          phone?: string
          platform_fee?: number
          pos_created_by?: string | null
          pos_discount?: Json | null
          pos_error?: string | null
          pos_fiscal_hash?: string | null
          pos_payments?: Json | null
          pos_receipt_number?: number | null
          pos_ref?: string | null
          pos_request_id?: string | null
          pos_session_id?: string | null
          pos_status?: string | null
          pos_synced_at?: string | null
          pos_tender?: Json | null
          pos_vat?: Json | null
          postal_code?: string | null
          promo_code?: string | null
          qr_mode?: string | null
          received_email_at?: string | null
          refund_status?: string
          refunded_amount?: number
          restaurant_email_at?: string | null
          restaurant_id?: string
          room_label?: string | null
          service_fee?: number
          slot?: string
          source?: string
          source_ref?: string | null
          status?: string
          subtotal?: number
          table_label?: string | null
          test_created_at?: string | null
          test_created_by?: string | null
          total?: number
          updated_at?: string
          zone_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "restaurant_drivers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_loyalty_account_id_fkey"
            columns: ["loyalty_account_id"]
            isOneToOne: false
            referencedRelation: "loyalty_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_pos_session_id_fkey"
            columns: ["pos_session_id"]
            isOneToOne: false
            referencedRelation: "pos_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      pos_cash_events: {
        Row: {
          amount: number
          created_at: string
          created_by: string
          id: string
          kind: string
          order_id: string | null
          reason: string
          request_id: string
          restaurant_id: string
          session_id: string
          snapshot: Json | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by: string
          id?: string
          kind: string
          order_id?: string | null
          reason: string
          request_id: string
          restaurant_id: string
          session_id: string
          snapshot?: Json | null
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string
          id?: string
          kind?: string
          order_id?: string | null
          reason?: string
          request_id?: string
          restaurant_id?: string
          session_id?: string
          snapshot?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "pos_cash_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pos_cash_events_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pos_cash_events_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "pos_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      pos_fiscal_archives: {
        Row: {
          content_text: string
          created_at: string
          created_by: string
          hash: string
          id: string
          kind: string
          period_key: string | null
          restaurant_id: string
          signature: string | null
          signing_key_id: string | null
        }
        ComputedFields: never
        Insert: {
          content_text: string
          created_at?: string
          created_by: string
          hash: string
          id?: string
          kind?: string
          period_key?: string | null
          restaurant_id: string
          signature?: string | null
          signing_key_id?: string | null
        }
        Update: {
          content_text?: string
          created_at?: string
          created_by?: string
          hash?: string
          id?: string
          kind?: string
          period_key?: string | null
          restaurant_id?: string
          signature?: string | null
          signing_key_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pos_fiscal_archives_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      pos_fiscal_closures: {
        Row: {
          created_at: string
          gt_perpetual: number
          hash: string
          id: string
          kind: string
          payload_text: string
          period_end: string
          period_key: string
          period_start: string
          previous_hash: string
          restaurant_id: string
          sequence: number
          totals: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          gt_perpetual: number
          hash: string
          id?: string
          kind: string
          payload_text: string
          period_end: string
          period_key: string
          period_start: string
          previous_hash: string
          restaurant_id: string
          sequence: number
          totals: NonNullable<Json>
        }
        Update: {
          created_at?: string
          gt_perpetual?: number
          hash?: string
          id?: string
          kind?: string
          payload_text?: string
          period_end?: string
          period_key?: string
          period_start?: string
          previous_hash?: string
          restaurant_id?: string
          sequence?: number
          totals?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "pos_fiscal_closures_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      pos_fiscal_corrections: {
        Row: {
          actor_id: string | null
          created_at: string
          hash: string
          id: string
          order_id: string
          payload_text: string
          previous_hash: string
          reason: string
          restaurant_id: string
          sequence: number
          session_id: string | null
          total: number
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          hash: string
          id?: string
          order_id: string
          payload_text: string
          previous_hash: string
          reason: string
          restaurant_id: string
          sequence: number
          session_id?: string | null
          total: number
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          hash?: string
          id?: string
          order_id?: string
          payload_text?: string
          previous_hash?: string
          reason?: string
          restaurant_id?: string
          sequence?: number
          session_id?: string | null
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "pos_fiscal_corrections_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pos_fiscal_corrections_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pos_fiscal_corrections_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "pos_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      pos_fiscal_receipts: {
        Row: {
          created_at: string
          hash: string
          id: string
          order_id: string
          payload_text: string
          previous_hash: string
          restaurant_id: string
          sequence: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          hash: string
          id?: string
          order_id: string
          payload_text: string
          previous_hash: string
          restaurant_id: string
          sequence: number
        }
        Update: {
          created_at?: string
          hash?: string
          id?: string
          order_id?: string
          payload_text?: string
          previous_hash?: string
          restaurant_id?: string
          sequence?: number
        }
        Relationships: [
          {
            foreignKeyName: "pos_fiscal_receipts_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pos_fiscal_receipts_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      pos_integrity_heads: {
        Row: {
          closure_hash: string
          closure_number: number
          correction_hash: string
          correction_number: number
          event_hash: string
          event_number: number
          gt_perpetual: number
          gt_perpetual_abs: number
          legacy_last_number: number
          receipt_hash: string
          receipt_number: number
          restaurant_id: string
          starts_at: string
        }
        ComputedFields: never
        Insert: {
          closure_hash?: string
          closure_number?: number
          correction_hash?: string
          correction_number?: number
          event_hash?: string
          event_number?: number
          gt_perpetual?: number
          gt_perpetual_abs?: number
          legacy_last_number?: number
          receipt_hash?: string
          receipt_number?: number
          restaurant_id: string
          starts_at?: string
        }
        Update: {
          closure_hash?: string
          closure_number?: number
          correction_hash?: string
          correction_number?: number
          event_hash?: string
          event_number?: number
          gt_perpetual?: number
          gt_perpetual_abs?: number
          legacy_last_number?: number
          receipt_hash?: string
          receipt_number?: number
          restaurant_id?: string
          starts_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pos_integrity_heads_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: true
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      pos_jet: {
        Row: {
          actor_id: string | null
          created_at: string
          event_type: string
          hash: string
          id: string
          payload_text: string
          previous_hash: string
          restaurant_id: string
          sequence: number
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          event_type: string
          hash: string
          id?: string
          payload_text: string
          previous_hash: string
          restaurant_id: string
          sequence: number
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          event_type?: string
          hash?: string
          id?: string
          payload_text?: string
          previous_hash?: string
          restaurant_id?: string
          sequence?: number
        }
        Relationships: [
          {
            foreignKeyName: "pos_jet_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      pos_parked_carts: {
        Row: {
          created_at: string
          created_by: string
          draft: NonNullable<Json>
          id: string
          label: string
          recalled_at: string | null
          request_id: string
          restaurant_id: string
          session_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          draft: NonNullable<Json>
          id?: string
          label: string
          recalled_at?: string | null
          request_id: string
          restaurant_id: string
          session_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          draft?: NonNullable<Json>
          id?: string
          label?: string
          recalled_at?: string | null
          request_id?: string
          restaurant_id?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pos_parked_carts_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pos_parked_carts_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "pos_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      pos_receipt_counters: {
        Row: {
          last_number: number
          restaurant_id: string
        }
        ComputedFields: never
        Insert: {
          last_number?: number
          restaurant_id: string
        }
        Update: {
          last_number?: number
          restaurant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pos_receipt_counters_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: true
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      pos_sessions: {
        Row: {
          closed_at: string | null
          closed_by: string | null
          counted_cash: number | null
          id: string
          opened_at: string
          opened_by: string
          opening_float: number
          restaurant_id: string
          z_number: number | null
          z_report: Json | null
        }
        ComputedFields: never
        Insert: {
          closed_at?: string | null
          closed_by?: string | null
          counted_cash?: number | null
          id?: string
          opened_at?: string
          opened_by: string
          opening_float?: number
          restaurant_id: string
          z_number?: number | null
          z_report?: Json | null
        }
        Update: {
          closed_at?: string | null
          closed_by?: string | null
          counted_cash?: number | null
          id?: string
          opened_at?: string
          opened_by?: string
          opening_float?: number
          restaurant_id?: string
          z_number?: number | null
          z_report?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "pos_sessions_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      pos_vault_copies: {
        Row: {
          archive_id: string
          hash: string
          object_key: string
          restaurant_id: string
          retain_until: string
          seal_key: string
          synced_at: string
        }
        ComputedFields: never
        Insert: {
          archive_id: string
          hash: string
          object_key: string
          restaurant_id: string
          retain_until: string
          seal_key: string
          synced_at?: string
        }
        Update: {
          archive_id?: string
          hash?: string
          object_key?: string
          restaurant_id?: string
          retain_until?: string
          seal_key?: string
          synced_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pos_vault_copies_archive_id_fkey"
            columns: ["archive_id"]
            isOneToOne: true
            referencedRelation: "pos_fiscal_archives"
            referencedColumns: ["id"]
          },
        ]
      }
      product_option_groups: {
        Row: {
          created_at: string
          group_id: string
          id: string
          product_id: string
          restaurant_id: string
          variant_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          group_id: string
          id?: string
          product_id: string
          restaurant_id: string
          variant_id?: string | null
        }
        Update: {
          created_at?: string
          group_id?: string
          id?: string
          product_id?: string
          restaurant_id?: string
          variant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "product_option_groups_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "option_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_option_groups_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_option_groups_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      product_variants: {
        Row: {
          created_at: string
          id: string
          is_available: boolean
          is_default: boolean
          name: string
          price: number
          product_id: string
          restaurant_id: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_available?: boolean
          is_default?: boolean
          name: string
          price?: number
          product_id: string
          restaurant_id: string
          sort_order?: number
        }
        Update: {
          created_at?: string
          id?: string
          is_available?: boolean
          is_default?: boolean
          name?: string
          price?: number
          product_id?: string
          restaurant_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "product_variants_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          audience: string
          created_at: string
          endpoint: string
          id: string
          last_at: string | null
          last_body: string | null
          last_title: string | null
          last_url: string | null
          order_id: string | null
          restaurant_id: string | null
        }
        ComputedFields: never
        Insert: {
          audience?: string
          created_at?: string
          endpoint: string
          id?: string
          last_at?: string | null
          last_body?: string | null
          last_title?: string | null
          last_url?: string | null
          order_id?: string | null
          restaurant_id?: string | null
        }
        Update: {
          audience?: string
          created_at?: string
          endpoint?: string
          id?: string
          last_at?: string | null
          last_body?: string | null
          last_title?: string | null
          last_url?: string | null
          order_id?: string | null
          restaurant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "push_subscriptions_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      reservation_charge_attempts: {
        Row: {
          actor_id: string
          amount_minor: number
          created_at: string
          currency: string
          finished_at: string | null
          id: string
          idempotency_key: string
          payment_intent: string | null
          payment_method: string
          provider_fingerprint: string
          reservation_id: string
          restaurant_id: string
          state: string
          stripe_customer: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          amount_minor: number
          created_at?: string
          currency: string
          finished_at?: string | null
          id?: string
          idempotency_key: string
          payment_intent?: string | null
          payment_method: string
          provider_fingerprint: string
          reservation_id: string
          restaurant_id: string
          state?: string
          stripe_customer: string
          updated_at?: string
        }
        Update: {
          actor_id?: string
          amount_minor?: number
          created_at?: string
          currency?: string
          finished_at?: string | null
          id?: string
          idempotency_key?: string
          payment_intent?: string | null
          payment_method?: string
          provider_fingerprint?: string
          reservation_id?: string
          restaurant_id?: string
          state?: string
          stripe_customer?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "reservation_charge_attempts_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: true
            referencedRelation: "reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_charge_attempts_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      reservations: {
        Row: {
          charge_ref: string | null
          charged_amount: number | null
          created_at: string
          customer_name: string
          email: string | null
          id: string
          no_show_fee: number
          notes: string | null
          party_size: number
          payment_method: string | null
          phone: string
          restaurant_id: string
          setup_intent: string | null
          starts_at: string
          status: string
          stripe_customer: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          charge_ref?: string | null
          charged_amount?: number | null
          created_at?: string
          customer_name: string
          email?: string | null
          id?: string
          no_show_fee?: number
          notes?: string | null
          party_size: number
          payment_method?: string | null
          phone: string
          restaurant_id: string
          setup_intent?: string | null
          starts_at: string
          status?: string
          stripe_customer?: string | null
          updated_at?: string
        }
        Update: {
          charge_ref?: string | null
          charged_amount?: number | null
          created_at?: string
          customer_name?: string
          email?: string | null
          id?: string
          no_show_fee?: number
          notes?: string | null
          party_size?: number
          payment_method?: string | null
          phone?: string
          restaurant_id?: string
          setup_intent?: string | null
          starts_at?: string
          status?: string
          stripe_customer?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "reservations_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_availability_notifications: {
        Row: {
          audit_id: string
          id: string
          occurred_at: string
          read_at: string | null
          restaurant_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          audit_id: string
          id?: string
          occurred_at: string
          read_at?: string | null
          restaurant_id: string
          user_id: string
        }
        Update: {
          audit_id?: string
          id?: string
          occurred_at?: string
          read_at?: string | null
          restaurant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_availability_notifications_audit_id_fkey"
            columns: ["audit_id"]
            isOneToOne: false
            referencedRelation: "restaurant_order_availability_audit"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "restaurant_availability_notifications_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_campaign_waves: {
        Row: {
          created_at: string
          created_by: string
          error: string | null
          id: string
          payload: NonNullable<Json>
          remaining_ids: string[]
          restaurant_id: string
          sent: number
          sent_emails: string[]
          state: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          error?: string | null
          id: string
          payload: NonNullable<Json>
          remaining_ids?: string[]
          restaurant_id: string
          sent?: number
          sent_emails?: string[]
          state?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          error?: string | null
          id?: string
          payload?: NonNullable<Json>
          remaining_ids?: string[]
          restaurant_id?: string
          sent?: number
          sent_emails?: string[]
          state?: string
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_campaign_waves_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_campaigns: {
        Row: {
          created_at: string
          created_by: string | null
          error: string | null
          id: string
          recipients: number
          restaurant_id: string
          status: string
          subject: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          error?: string | null
          id?: string
          recipients?: number
          restaurant_id: string
          status?: string
          subject: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          error?: string | null
          id?: string
          recipients?: number
          restaurant_id?: string
          status?: string
          subject?: string
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_campaigns_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_courier_pins: {
        Row: {
          failed_attempts: number
          locked_until: string | null
          pin_hash: string
          restaurant_id: string
          salt: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          failed_attempts?: number
          locked_until?: string | null
          pin_hash: string
          restaurant_id: string
          salt: string
          updated_at?: string
        }
        Update: {
          failed_attempts?: number
          locked_until?: string | null
          pin_hash?: string
          restaurant_id?: string
          salt?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_courier_pins_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: true
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_customers: {
        Row: {
          consent_at: string | null
          consent_source: string | null
          created_at: string
          email: string | null
          first_name: string | null
          id: string
          last_name: string | null
          marketing_consent: boolean
          name: string | null
          notes: string | null
          phone: string | null
          restaurant_id: string
          source: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          consent_at?: string | null
          consent_source?: string | null
          created_at?: string
          email?: string | null
          first_name?: string | null
          id?: string
          last_name?: string | null
          marketing_consent?: boolean
          name?: string | null
          notes?: string | null
          phone?: string | null
          restaurant_id: string
          source?: string
          updated_at?: string
        }
        Update: {
          consent_at?: string | null
          consent_source?: string | null
          created_at?: string
          email?: string | null
          first_name?: string | null
          id?: string
          last_name?: string | null
          marketing_consent?: boolean
          name?: string | null
          notes?: string | null
          phone?: string | null
          restaurant_id?: string
          source?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_customers_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_deletion_audit: {
        Row: {
          approved_test_cleanup: boolean
          deleted_at: string
          deleted_by: string
          deleted_orders: number
          id: string
          restaurant_id: string
          restaurant_name: string
          restaurant_slug: string
        }
        ComputedFields: never
        Insert: {
          approved_test_cleanup?: boolean
          deleted_at?: string
          deleted_by: string
          deleted_orders: number
          id?: string
          restaurant_id: string
          restaurant_name: string
          restaurant_slug: string
        }
        Update: {
          approved_test_cleanup?: boolean
          deleted_at?: string
          deleted_by?: string
          deleted_orders?: number
          id?: string
          restaurant_id?: string
          restaurant_name?: string
          restaurant_slug?: string
        }
        Relationships: []
      }
      restaurant_drivers: {
        Row: {
          active: boolean
          created_at: string
          id: string
          name: string
          phone: string | null
          restaurant_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          name: string
          phone?: string | null
          restaurant_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          name?: string
          phone?: string | null
          restaurant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_drivers_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_invoices: {
        Row: {
          buyer_b2b: Json | null
          buyer_b2b_by: string | null
          buyer_b2b_updated_at: string | null
          created_at: string
          data: NonNullable<Json>
          id: string
          issued_at: string
          number: string
          order_id: string
          restaurant_id: string
          seq: number
          year: number | null
        }
        ComputedFields: never
        Insert: {
          buyer_b2b?: Json | null
          buyer_b2b_by?: string | null
          buyer_b2b_updated_at?: string | null
          created_at?: string
          data: NonNullable<Json>
          id?: string
          issued_at?: string
          number: string
          order_id: string
          restaurant_id: string
          seq: number
          year?: number | null
        }
        Update: {
          buyer_b2b?: Json | null
          buyer_b2b_by?: string | null
          buyer_b2b_updated_at?: string | null
          created_at?: string
          data?: NonNullable<Json>
          id?: string
          issued_at?: string
          number?: string
          order_id?: string
          restaurant_id?: string
          seq?: number
          year?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_invoices_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "restaurant_invoices_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_kiosk_pins: {
        Row: {
          failed_attempts: number
          locked_until: string | null
          pin_hash: string
          restaurant_id: string
          salt: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          failed_attempts?: number
          locked_until?: string | null
          pin_hash: string
          restaurant_id: string
          salt: string
          updated_at?: string
        }
        Update: {
          failed_attempts?: number
          locked_until?: string | null
          pin_hash?: string
          restaurant_id?: string
          salt?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_kiosk_pins_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: true
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_kitchen_pins: {
        Row: {
          failed_attempts: number
          locked_until: string | null
          pin_hash: string
          restaurant_id: string
          salt: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          failed_attempts?: number
          locked_until?: string | null
          pin_hash: string
          restaurant_id: string
          salt: string
          updated_at?: string
        }
        Update: {
          failed_attempts?: number
          locked_until?: string | null
          pin_hash?: string
          restaurant_id?: string
          salt?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_kitchen_pins_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: true
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_members: {
        Row: {
          created_at: string
          id: string
          notification_modes: string[] | null
          notification_roles: string[]
          restaurant_id: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          notification_modes?: string[] | null
          notification_roles?: string[]
          restaurant_id: string
          role: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          notification_modes?: string[] | null
          notification_roles?: string[]
          restaurant_id?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_members_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_order_availability_audit: {
        Row: {
          action: string
          actor_email: string | null
          actor_user_id: string | null
          id: string
          occurred_at: string
          restaurant_id: string
          resume_at: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_email?: string | null
          actor_user_id?: string | null
          id?: string
          occurred_at?: string
          restaurant_id: string
          resume_at?: string | null
        }
        Update: {
          action?: string
          actor_email?: string | null
          actor_user_id?: string | null
          id?: string
          occurred_at?: string
          restaurant_id?: string
          resume_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_order_availability_audit_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_payment_providers: {
        Row: {
          credentials: NonNullable<Json>
          enabled: boolean
          provider: string
          restaurant_id: string
          settings: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          credentials?: NonNullable<Json>
          enabled?: boolean
          provider: string
          restaurant_id: string
          settings?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          credentials?: NonNullable<Json>
          enabled?: boolean
          provider?: string
          restaurant_id?: string
          settings?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_payment_providers_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_pdp_configs: {
        Row: {
          account_id: string
          mandate_signed: boolean
          provider: string
          restaurant_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          account_id?: string
          mandate_signed?: boolean
          provider: string
          restaurant_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          account_id?: string
          mandate_signed?: boolean
          provider?: string
          restaurant_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_pdp_configs_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: true
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_pos_connectors: {
        Row: {
          credentials: NonNullable<Json>
          provider: string
          restaurant_id: string
          settings: NonNullable<Json>
          silent_sync: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          credentials?: NonNullable<Json>
          provider?: string
          restaurant_id: string
          settings?: NonNullable<Json>
          silent_sync?: boolean
          updated_at?: string
        }
        Update: {
          credentials?: NonNullable<Json>
          provider?: string
          restaurant_id?: string
          settings?: NonNullable<Json>
          silent_sync?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_pos_connectors_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: true
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_promo_codes: {
        Row: {
          active: boolean
          code: string
          created_at: string
          ends_at: string | null
          id: string
          kind: string
          min_order: number
          restaurant_id: string
          scope: Json | null
          starts_at: string | null
          updated_at: string
          uses: number
          value: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          ends_at?: string | null
          id?: string
          kind: string
          min_order?: number
          restaurant_id: string
          scope?: Json | null
          starts_at?: string | null
          updated_at?: string
          uses?: number
          value: number
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          ends_at?: string | null
          id?: string
          kind?: string
          min_order?: number
          restaurant_id?: string
          scope?: Json | null
          starts_at?: string | null
          updated_at?: string
          uses?: number
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_promo_codes_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_sms_campaigns: {
        Row: {
          content: string
          created_at: string
          created_by: string
          customer_ids: string[]
          error: string | null
          id: string
          name: string
          remaining_ids: string[]
          restaurant_id: string
          sender: string
          sent: number
          sent_phones: string[]
          skipped: number
          state: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          created_by: string
          customer_ids: string[]
          error?: string | null
          id: string
          name: string
          remaining_ids?: string[]
          restaurant_id: string
          sender: string
          sent?: number
          sent_phones?: string[]
          skipped?: number
          state?: string
        }
        Update: {
          content?: string
          created_at?: string
          created_by?: string
          customer_ids?: string[]
          error?: string | null
          id?: string
          name?: string
          remaining_ids?: string[]
          restaurant_id?: string
          sender?: string
          sent?: number
          sent_phones?: string[]
          skipped?: number
          state?: string
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_sms_campaigns_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_sms_deliveries: {
        Row: {
          campaign_id: string
          created_at: string
          customer_id: string | null
          error: string | null
          id: string
          message_id: string | null
          phone: string
          state: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          created_at?: string
          customer_id?: string | null
          error?: string | null
          id?: string
          message_id?: string | null
          phone: string
          state?: string
        }
        Update: {
          campaign_id?: string
          created_at?: string
          customer_id?: string | null
          error?: string | null
          id?: string
          message_id?: string | null
          phone?: string
          state?: string
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_sms_deliveries_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "restaurant_sms_campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_voice_calls: {
        Row: {
          call_id: string
          caller: string | null
          created_at: string
          duration_seconds: number | null
          ended_reason: string | null
          id: string
          order_number: number | null
          restaurant_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          call_id: string
          caller?: string | null
          created_at?: string
          duration_seconds?: number | null
          ended_reason?: string | null
          id?: string
          order_number?: number | null
          restaurant_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          call_id?: string
          caller?: string | null
          created_at?: string
          duration_seconds?: number | null
          ended_reason?: string | null
          id?: string
          order_number?: number | null
          restaurant_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_voice_calls_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurant_voice_channels: {
        Row: {
          calls_count: number
          created_at: string
          enabled: boolean
          last_call_at: string | null
          phone_number: string | null
          restaurant_id: string
          updated_at: string
          webhook_secret: string
        }
        ComputedFields: never
        Insert: {
          calls_count?: number
          created_at?: string
          enabled?: boolean
          last_call_at?: string | null
          phone_number?: string | null
          restaurant_id: string
          updated_at?: string
          webhook_secret: string
        }
        Update: {
          calls_count?: number
          created_at?: string
          enabled?: boolean
          last_call_at?: string | null
          phone_number?: string | null
          restaurant_id?: string
          updated_at?: string
          webhook_secret?: string
        }
        Relationships: [
          {
            foreignKeyName: "restaurant_voice_channels_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: true
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      restaurants: {
        Row: {
          active: boolean
          address: string | null
          brand: NonNullable<Json>
          city: string | null
          config: NonNullable<Json>
          created_at: string
          delivery: NonNullable<Json>
          email: string | null
          enabled_features: NonNullable<Json>
          id: string
          is_vapi_web_enabled: boolean
          legal: NonNullable<Json>
          logo_url: string | null
          menu: Json | null
          menu_key: string
          name: string
          opening: NonNullable<Json>
          phone: string | null
          slug: string
          sort_order: number
          updated_at: string
          vapi_assistant_id: string | null
          vapi_phone_number: string | null
          vapi_public_key: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          address?: string | null
          brand?: NonNullable<Json>
          city?: string | null
          config?: NonNullable<Json>
          created_at?: string
          delivery?: NonNullable<Json>
          email?: string | null
          enabled_features?: NonNullable<Json>
          id?: string
          is_vapi_web_enabled?: boolean
          legal?: NonNullable<Json>
          logo_url?: string | null
          menu?: Json | null
          menu_key: string
          name: string
          opening?: NonNullable<Json>
          phone?: string | null
          slug: string
          sort_order?: number
          updated_at?: string
          vapi_assistant_id?: string | null
          vapi_phone_number?: string | null
          vapi_public_key?: string | null
        }
        Update: {
          active?: boolean
          address?: string | null
          brand?: NonNullable<Json>
          city?: string | null
          config?: NonNullable<Json>
          created_at?: string
          delivery?: NonNullable<Json>
          email?: string | null
          enabled_features?: NonNullable<Json>
          id?: string
          is_vapi_web_enabled?: boolean
          legal?: NonNullable<Json>
          logo_url?: string | null
          menu?: Json | null
          menu_key?: string
          name?: string
          opening?: NonNullable<Json>
          phone?: string | null
          slug?: string
          sort_order?: number
          updated_at?: string
          vapi_assistant_id?: string | null
          vapi_phone_number?: string | null
          vapi_public_key?: string | null
        }
        Relationships: []
      }
      staff_push_deliveries: {
        Row: {
          created_at: string
          device_id: string
          id: string
          order_id: string
          read_at: string | null
          restaurant_id: string
          title: string
          url: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device_id: string
          id?: string
          order_id: string
          read_at?: string | null
          restaurant_id: string
          title: string
          url: string
        }
        Update: {
          created_at?: string
          device_id?: string
          id?: string
          order_id?: string
          read_at?: string | null
          restaurant_id?: string
          title?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_push_deliveries_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "staff_push_devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_push_deliveries_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_push_deliveries_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_push_devices: {
        Row: {
          endpoint: string
          expires_at: string
          id: string
          restaurant_ids: string[]
          token_hash: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          endpoint: string
          expires_at?: string
          id?: string
          restaurant_ids?: string[]
          token_hash: string
          updated_at?: string
          user_id: string
        }
        Update: {
          endpoint?: string
          expires_at?: string
          id?: string
          restaurant_ids?: string[]
          token_hash?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      agency_register_kiosk: {
        Args: {
          _kiosk: string
          _label: string
          _restaurant: string
          _starts: string
        }
        Returns: string
      }
      agency_remove_licensed_kiosk: {
        Args: { _confirmation: string; _kiosk: string; _restaurant: string }
        Returns: undefined
      }
      agency_save_kiosk_readers: {
        Args: { _kiosks: Json; _restaurant: string }
        Returns: undefined
      }
      agency_save_licensed_kiosk: {
        Args: {
          _kiosk: string
          _label: string
          _notes: string
          _previous: string
          _reader: string
          _restaurant: string
          _starts: string
          _status: string
        }
        Returns: string
      }
      agency_set_kiosk_active: {
        Args: { _active: boolean; _kiosk: string; _restaurant: string }
        Returns: undefined
      }
      approved_restaurant_test_cleanup: {
        Args: { _id: string }
        Returns: boolean
      }
      can_access_restaurant: {
        Args: { _restaurant_id: string; _user_id: string }
        Returns: boolean
      }
      can_read_restaurant_orders: {
        Args: { _restaurant: string }
        Returns: boolean
      }
      can_use_pos: {
        Args: { _restaurant_id: string; _user_id: string }
        Returns: boolean
      }
      change_reservation_status: {
        Args: { _actor_id: string; _reservation_id: string; _status: string }
        Returns: undefined
      }
      claim_kiosk_pin_attempt: {
        Args: { _caller_key: string }
        Returns: boolean
      }
      claim_reservation_charge: {
        Args: {
          _actor_id: string
          _provider_fingerprint: string
          _reservation_id: string
        }
        Returns: Json
      }
      close_pos_register: {
        Args: {
          _counted_cash: number
          _restaurant_id: string
          _user_id: string
        }
        Returns: Json
      }
      consume_availability_notifications: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          occurred_at: string
          restaurant_id: string
          restaurant_name: string
          restaurant_slug: string
        }[]
      }
      cron_unschedule_if_exists: {
        Args: { _job_name: string }
        Returns: undefined
      }
      delete_agency_restaurant: {
        Args: { _confirmation: string; _id: string }
        Returns: Json
      }
      duplicate_agency_restaurant: {
        Args: {
          _copy_brand: boolean
          _copy_opening: boolean
          _identity: Json
          _menu: Json
          _options: Json
          _source: string
        }
        Returns: string
      }
      expire_order_at_deadline: {
        Args: { _order_id: string }
        Returns: undefined
      }
      finish_reservation_charge: {
        Args: {
          _actor_id: string
          _attempt_id: string
          _payment_intent: string
          _state: string
        }
        Returns: undefined
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_restaurant_manager: {
        Args: { _restaurant_id: string; _user_id: string }
        Returns: boolean
      }
      is_staff: { Args: { _user_id: string }; Returns: boolean }
      issue_invoice: {
        Args: { _data: Json; _order_id: string; _restaurant_id: string }
        Returns: {
          buyer_b2b: Json | null
          buyer_b2b_by: string | null
          buyer_b2b_updated_at: string | null
          created_at: string
          data: NonNullable<Json>
          id: string
          issued_at: string
          number: string
          order_id: string
          restaurant_id: string
          seq: number
          year: number | null
        }
        SetofOptions: {
          from: "*"
          to: "restaurant_invoices"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      kitchen_auth_session_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      loyalty_apply: {
        Args: {
          _account: string
          _actor: string
          _kind: string
          _note: string
          _order: string
          _points: number
          _ref: string
        }
        Returns: number
      }
      loyalty_expire_inactive: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      next_order_service: {
        Args: { _now: string; _opening: Json }
        Returns: string
      }
      notify_order_expiration: {
        Args: { _order_id: string }
        Returns: undefined
      }
      pos_append_jet: {
        Args: {
          _actor: string
          _details: Json
          _restaurant: string
          _type: string
        }
        Returns: undefined
      }
      pos_close_period: {
        Args: { _key: string; _kind: string; _restaurant: string }
        Returns: string
      }
      pos_integrity_snapshot: { Args: { _restaurant: string }; Returns: Json }
      pos_issue_correction: {
        Args: { _actor: string; _order_id: string; _reason: string }
        Returns: Json
      }
      pos_run_due_closures: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      pos_session_report: {
        Args: { _counted?: number; _session_id: string }
        Returns: Json
      }
      read_restaurant_menu_options: {
        Args: { _restaurant_id: string }
        Returns: Json
      }
      record_refund: {
        Args: {
          _amount: number
          _data: Json
          _key: string
          _order_id: string
          _provider: string
          _provider_refund_id: string
          _reason: string
          _restaurant_id: string
          _user: string
        }
        Returns: {
          amount: number
          created_at: string
          created_by: string | null
          credit_note_number: string
          data: NonNullable<Json>
          id: string
          idempotency_key: string
          order_id: string
          payment_provider: string
          provider_refund_id: string | null
          reason: string
          restaurant_id: string
          seq: number
          year: number
        }
        SetofOptions: {
          from: "*"
          to: "order_refunds"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      renew_kitchen_access: { Args: { _restaurant: string }; Returns: boolean }
      resume_due_order_availability: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      resume_order_availability_at: {
        Args: { _restaurant_id: string; _resume_at: string }
        Returns: number
      }
      revoke_kitchen_access: {
        Args: { _restaurant: string }
        Returns: undefined
      }
      schedule_order_availability_resume: {
        Args: { _restaurant_id: string; _resume_at: string }
        Returns: undefined
      }
      schedule_order_expiration: {
        Args: { _order_id: string }
        Returns: undefined
      }
      set_orders_paused: {
        Args: { _paused: boolean; _restaurant_id: string }
        Returns: Json
      }
      unschedule_order_availability_resume: {
        Args: { _restaurant_id: string }
        Returns: undefined
      }
      unschedule_order_expiration: {
        Args: { _order_id: string }
        Returns: undefined
      }
      void_pos_sale: {
        Args: {
          _order_id: string
          _reason: string
          _request_id: string
          _restaurant_id: string
          _user_id: string
        }
        Returns: Json
      }
    }
    Enums: {
      app_role: "admin" | "staff"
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
      app_role: ["admin", "staff"],
    },
  },
} as const
