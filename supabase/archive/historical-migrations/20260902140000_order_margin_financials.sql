-- Financial inputs and immutable order snapshots for Admin margin estimates.
-- Existing cost_price and product_variants.cost are reused; no duplicate cost columns.

ALTER TABLE public.settings
  ADD COLUMN IF NOT EXISTS payment_fee_credit_one_time NUMERIC(6,3) NOT NULL DEFAULT 4.980,
  ADD COLUMN IF NOT EXISTS payment_fee_credit_installments NUMERIC(6,3) NOT NULL DEFAULT 5.310,
  ADD COLUMN IF NOT EXISTS payment_fee_debit NUMERIC(6,3) NOT NULL DEFAULT 1.990,
  ADD COLUMN IF NOT EXISTS payment_fee_pix NUMERIC(6,3) NOT NULL DEFAULT 0.000,
  ADD COLUMN IF NOT EXISTS payment_fee_boleto NUMERIC(6,3) NOT NULL DEFAULT 0.000;

ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS supplier_cost_unit_snapshot NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS supplier_cost_total_snapshot NUMERIC(12,2);

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS payment_fee_rate_snapshot NUMERIC(6,3),
  ADD COLUMN IF NOT EXISTS payment_fee_amount_snapshot NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS payment_fee_label_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS shipping_cost_actual NUMERIC(12,2);

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'settings_payment_fee_rates_non_negative'
  ) THEN
    ALTER TABLE public.settings
      ADD CONSTRAINT settings_payment_fee_rates_non_negative CHECK (
        payment_fee_credit_one_time >= 0 AND
        payment_fee_credit_installments >= 0 AND
        payment_fee_debit >= 0 AND
        payment_fee_pix >= 0 AND
        payment_fee_boleto >= 0
      );
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'orders_shipping_cost_actual_non_negative'
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_shipping_cost_actual_non_negative
      CHECK (shipping_cost_actual IS NULL OR shipping_cost_actual >= 0);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'order_items_supplier_cost_snapshot_non_negative'
  ) THEN
    ALTER TABLE public.order_items
      ADD CONSTRAINT order_items_supplier_cost_snapshot_non_negative CHECK (
        (supplier_cost_unit_snapshot IS NULL OR supplier_cost_unit_snapshot >= 0) AND
        (supplier_cost_total_snapshot IS NULL OR supplier_cost_total_snapshot >= 0)
      );
  END IF;
END $$;
