alter table public.reviews
  add column if not exists order_id uuid references public.orders(id) on delete set null,
  add column if not exists customer_id uuid references auth.users(id) on delete set null,
  add column if not exists variant_id uuid references public.product_variants(id) on delete set null;

create unique index if not exists reviews_verified_order_product_variant
  on public.reviews(order_id, product_id, coalesce(variant_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where order_id is not null and customer_id is not null;

create or replace function public.submit_verified_product_review(
  p_order_id uuid,
  p_product_id uuid,
  p_variant_id uuid,
  p_customer_name text,
  p_rating integer,
  p_comment text
)
returns public.reviews
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.reviews;
begin
  if auth.uid() is null then raise exception 'Usuário não autenticado'; end if;
  if not exists (select 1 from public.orders where id = p_order_id and customer_id = auth.uid()) then
    raise exception 'Pedido não pertence ao usuário';
  end if;
  if not exists (select 1 from public.order_items where order_id = p_order_id and product_id = p_product_id and (p_variant_id is null or variant_id = p_variant_id)) then
    raise exception 'Produto não pertence ao pedido';
  end if;
  insert into public.reviews (product_id, customer_name, rating, comment, active, order_id, customer_id, variant_id)
  values (p_product_id, nullif(trim(p_customer_name), ''), greatest(1, least(5, p_rating)), nullif(trim(p_comment), ''), false, p_order_id, auth.uid(), p_variant_id)
  returning * into result;
  return result;
exception when unique_violation then
  raise exception 'Este produto já foi avaliado neste pedido';
end;
$$;

revoke all on function public.submit_verified_product_review(uuid, uuid, uuid, text, integer, text) from public;
grant execute on function public.submit_verified_product_review(uuid, uuid, uuid, text, integer, text) to authenticated;

alter table public.reviews enable row level security;
drop policy if exists "Users can view own product reviews" on public.reviews;
create policy "Users can view own product reviews" on public.reviews
  for select to authenticated using (customer_id = auth.uid());
