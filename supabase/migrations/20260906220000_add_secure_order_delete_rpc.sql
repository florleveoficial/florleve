-- ============================================================================
-- RPC segura para exclusão de pedidos com validação de status no banco.
-- ============================================================================
-- Regra: SOMENTE pedidos com payment_status = 'rejected'
-- OU fulfillment_status = 'delivered' podem ser excluídos.
-- A validação happen inteiramente no banco — frontend envia SOMENTE o ID.
-- ============================================================================

-- ── 1. Exclusão individual segura ────────────────────────────────────
CREATE OR REPLACE FUNCTION public.delete_order_if_allowed(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order record;
  v_is_admin boolean;
BEGIN
  -- Verificar se é admin
  v_is_admin := public.is_admin();
  IF NOT v_is_admin THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Acesso negado.'
    );
  END IF;

  -- Buscar o pedido
  SELECT id, payment_status, fulfillment_status
  INTO v_order
  FROM public.orders
  WHERE id = p_order_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Pedido não encontrado.'
    );
  END IF;

  -- Validar status permitido
  IF v_order.payment_status != 'rejected'
     AND v_order.fulfillment_status != 'delivered' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Este pedido não pode ser excluído.'
    );
  END IF;

  -- Excluir (FKs com CASCADE removem dependências automaticamente)
  DELETE FROM public.orders WHERE id = p_order_id;

  RETURN jsonb_build_object(
    'success', true,
    'deleted_order_id', p_order_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.delete_order_if_allowed(uuid) FROM public;
REVOKE ALL ON FUNCTION public.delete_order_if_allowed(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.delete_order_if_allowed(uuid) TO authenticated;

-- ── 2. Exclusão em lote segura ───────────────────────────────────────
CREATE OR REPLACE FUNCTION public.delete_orders_if_allowed(p_order_ids uuid[])
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_is_admin boolean;
  v_id uuid;
  v_order record;
  v_deleted uuid[] := '{}';
  v_blocked uuid[] := '{}';
  v_not_found uuid[] := '{}';
BEGIN
  -- Verificar se é admin
  v_is_admin := public.is_admin();
  IF NOT v_is_admin THEN
    RETURN jsonb_build_object(
      'deleted', '[]'::jsonb,
      'blocked', '[]'::jsonb,
      'not_found', '[]'::jsonb,
      'error', 'Acesso negado.'
    );
  END IF;

  -- Processar cada ID
  FOREACH v_id IN ARRAY p_order_ids
  LOOP
    -- Buscar o pedido
    SELECT id, payment_status, fulfillment_status
    INTO v_order
    FROM public.orders
    WHERE id = v_id;

    IF NOT FOUND THEN
      v_not_found := array_append(v_not_found, v_id);
      CONTINUE;
    END IF;

    -- Validar status permitido
    IF v_order.payment_status != 'rejected'
       AND v_order.fulfillment_status != 'delivered' THEN
      v_blocked := array_append(v_blocked, v_id);
      CONTINUE;
    END IF;

    -- Excluir
    DELETE FROM public.orders WHERE id = v_id;
    v_deleted := array_append(v_deleted, v_id);
  END LOOP;

  RETURN jsonb_build_object(
    'deleted', to_jsonb(v_deleted),
    'blocked', to_jsonb(v_blocked),
    'not_found', to_jsonb(v_not_found)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.delete_orders_if_allowed(uuid[]) FROM public;
REVOKE ALL ON FUNCTION public.delete_orders_if_allowed(uuid[]) FROM anon;
GRANT EXECUTE ON FUNCTION public.delete_orders_if_allowed(uuid[]) TO authenticated;
