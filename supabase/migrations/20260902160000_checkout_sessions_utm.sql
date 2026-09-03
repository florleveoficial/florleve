-- Persist checkout progress and attribution without duplicating orders.
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS utm_source TEXT,
  ADD COLUMN IF NOT EXISTS utm_medium TEXT,
  ADD COLUMN IF NOT EXISTS utm_campaign TEXT,
  ADD COLUMN IF NOT EXISTS utm_content TEXT,
  ADD COLUMN IF NOT EXISTS utm_term TEXT;

CREATE TABLE IF NOT EXISTS public.checkout_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id TEXT NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  customer_email TEXT,
  customer_phone TEXT,
  cart_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  cart_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  checkout_step TEXT NOT NULL DEFAULT 'identification',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'abandoned', 'converted')),
  converted_order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  utm_content TEXT,
  utm_term TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_checkout_sessions_user_id ON public.checkout_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_checkout_sessions_status_updated ON public.checkout_sessions(status, updated_at);
CREATE INDEX IF NOT EXISTS idx_orders_utm_source ON public.orders(utm_source);

ALTER TABLE public.checkout_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own checkout sessions" ON public.checkout_sessions;
CREATE POLICY "Users can view own checkout sessions" ON public.checkout_sessions
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can create own checkout sessions" ON public.checkout_sessions;
CREATE POLICY "Users can create own checkout sessions" ON public.checkout_sessions
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own checkout sessions" ON public.checkout_sessions;
CREATE POLICY "Users can update own checkout sessions" ON public.checkout_sessions
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Admins can view checkout sessions" ON public.checkout_sessions;
CREATE POLICY "Admins can view checkout sessions" ON public.checkout_sessions
  FOR SELECT USING ((SELECT email FROM auth.users WHERE id = auth.uid()) = 'florleveoficial@gmail.com');

DROP TRIGGER IF EXISTS set_checkout_sessions_updated_at ON public.checkout_sessions;
CREATE TRIGGER set_checkout_sessions_updated_at
  BEFORE UPDATE ON public.checkout_sessions
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.checkout_sessions;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
