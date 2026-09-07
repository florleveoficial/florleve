export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.17";
  };
  public: {
    Tables: {
      addresses: {
        Row: {
          city: string;
          complement: string | null;
          created_at: string;
          district: string;
          id: string;
          is_default: boolean;
          label: string;
          number: string;
          recipient: string;
          state: string;
          street: string;
          updated_at: string;
          user_id: string;
          zip_code: string;
        };
        Insert: {
          city?: string;
          complement?: string | null;
          created_at?: string;
          district?: string;
          id?: string;
          is_default?: boolean;
          label?: string;
          number?: string;
          recipient?: string;
          state?: string;
          street?: string;
          updated_at?: string;
          user_id: string;
          zip_code?: string;
        };
        Update: {
          city?: string;
          complement?: string | null;
          created_at?: string;
          district?: string;
          id?: string;
          is_default?: boolean;
          label?: string;
          number?: string;
          recipient?: string;
          state?: string;
          street?: string;
          updated_at?: string;
          user_id?: string;
          zip_code?: string;
        };
        Relationships: [];
      };
      categories: {
        Row: {
          active: boolean;
          created_at: string;
          description: string | null;
          id: string;
          image_path: string | null;
          name: string;
          slug: string;
          sort_order: number;
          updated_at: string;
        };
        Insert: {
          active?: boolean;
          created_at?: string;
          description?: string | null;
          id?: string;
          image_path?: string | null;
          name: string;
          slug: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          description?: string | null;
          id?: string;
          image_path?: string | null;
          name?: string;
          slug?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      product_images: {
        Row: {
          created_at: string;
          id: string;
          is_primary: boolean;
          product_id: string;
          sort_order: number;
          storage_path: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          is_primary?: boolean;
          product_id: string;
          sort_order?: number;
          storage_path: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_primary?: boolean;
          product_id?: string;
          sort_order?: number;
          storage_path?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "product_images_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      products: {
        Row: {
          allow_backorder: boolean;
          category_id: string | null;
          checkout_url: string | null;
          compare_at_price: number | null;
          cost_price: number | null;
          created_at: string;
          description: string | null;
          description_images: Json | null;
          free_shipping: boolean | null;
          has_variants: boolean;
          id: string;
          installments: number | null;
          is_available: boolean | null;
          is_best_seller: boolean | null;
          is_featured: boolean | null;
          is_new: boolean | null;
          is_offer: boolean | null;
          low_stock_threshold: number | null;
          name: string;
          price: number;
          rating: number;
          reviews: number;
          seo_description: string | null;
          seo_title: string | null;
          short_description: string | null;
          sku: string | null;
          slug: string;
          sold_count: number | null;
          status: string;
          stock: number | null;
          track_inventory: boolean | null;
          updated_at: string;
          video_url: string | null;
        };
        Insert: {
          allow_backorder?: boolean;
          category_id?: string | null;
          checkout_url?: string | null;
          compare_at_price?: number | null;
          cost_price?: number | null;
          created_at?: string;
          description?: string | null;
          description_images?: Json | null;
          free_shipping?: boolean | null;
          has_variants?: boolean;
          id?: string;
          installments?: number | null;
          is_available?: boolean | null;
          is_best_seller?: boolean | null;
          is_featured?: boolean | null;
          is_new?: boolean | null;
          is_offer?: boolean | null;
          low_stock_threshold?: number | null;
          name: string;
          price?: number;
          rating?: number;
          reviews?: number;
          seo_description?: string | null;
          seo_title?: string | null;
          short_description?: string | null;
          sku?: string | null;
          slug: string;
          sold_count?: number | null;
          status?: string;
          stock?: number | null;
          track_inventory?: boolean | null;
          updated_at?: string;
          video_url?: string | null;
        };
        Update: {
          allow_backorder?: boolean;
          category_id?: string | null;
          checkout_url?: string | null;
          compare_at_price?: number | null;
          cost_price?: number | null;
          created_at?: string;
          description?: string | null;
          description_images?: Json | null;
          free_shipping?: boolean | null;
          has_variants?: boolean;
          id?: string;
          installments?: number | null;
          is_available?: boolean | null;
          is_best_seller?: boolean | null;
          is_featured?: boolean | null;
          is_new?: boolean | null;
          is_offer?: boolean | null;
          low_stock_threshold?: number | null;
          name?: string;
          price?: number;
          rating?: number;
          reviews?: number;
          seo_description?: string | null;
          seo_title?: string | null;
          short_description?: string | null;
          sku?: string | null;
          slug?: string;
          sold_count?: number | null;
          status?: string;
          stock?: number | null;
          track_inventory?: boolean | null;
          updated_at?: string;
          video_url?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
        ];
      };
      product_variants: {
        Row: {
          barcode: string | null;
          compare_at_price: number | null;
          cost: number | null;
          created_at: string;
          height: number | null;
          id: string;
          image_url: string | null;
          is_active: boolean;
          length: number | null;
          option_values: Json | null;
          position: number;
          price: number | null;
          product_id: string;
          sku: string | null;
          stock: number | null;
          title: string | null;
          updated_at: string;
          weight: number | null;
          width: number | null;
        };
        Insert: {
          barcode?: string | null;
          compare_at_price?: number | null;
          cost?: number | null;
          created_at?: string;
          height?: number | null;
          id?: string;
          image_url?: string | null;
          is_active?: boolean;
          length?: number | null;
          option_values?: Json | null;
          position?: number;
          price?: number | null;
          product_id: string;
          sku?: string | null;
          stock?: number | null;
          title?: string | null;
          updated_at?: string;
          weight?: number | null;
          width?: number | null;
        };
        Update: {
          barcode?: string | null;
          compare_at_price?: number | null;
          cost?: number | null;
          created_at?: string;
          height?: number | null;
          id?: string;
          image_url?: string | null;
          is_active?: boolean;
          length?: number | null;
          option_values?: Json | null;
          position?: number;
          price?: number | null;
          product_id?: string;
          sku?: string | null;
          stock?: number | null;
          title?: string | null;
          updated_at?: string;
          weight?: number | null;
          width?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "product_variants_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      product_option_values: {
        Row: {
          created_at: string;
          id: string;
          option_id: string;
          position: number;
          value: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          option_id: string;
          position?: number;
          value: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          option_id?: string;
          position?: number;
          value?: string;
        };
        Relationships: [
          {
            foreignKeyName: "product_option_values_option_id_fkey";
            columns: ["option_id"];
            isOneToOne: false;
            referencedRelation: "product_options";
            referencedColumns: ["id"];
          },
        ];
      };
      product_options: {
        Row: {
          created_at: string;
          id: string;
          name: string;
          position: number;
          product_id: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          name: string;
          position?: number;
          product_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          name?: string;
          position?: number;
          product_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "product_options_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          email: string | null;
          first_name: string;
          id: string;
          last_name: string;
          phone: string | null;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          email?: string | null;
          first_name?: string;
          id: string;
          last_name?: string;
          phone?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          email?: string | null;
          first_name?: string;
          id?: string;
          last_name?: string;
          phone?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      variant_option_values: {
        Row: {
          id: string;
          option_value_id: string;
          variant_id: string;
        };
        Insert: {
          id?: string;
          option_value_id: string;
          variant_id: string;
        };
        Update: {
          id?: string;
          option_value_id?: string;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "variant_option_values_option_value_id_fkey";
            columns: ["option_value_id"];
            isOneToOne: false;
            referencedRelation: "product_option_values";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "variant_option_values_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      [_ in never]: never;
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
