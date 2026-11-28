create function public.get_co_purchases(p_product uuid)
returns table(product_id uuid)
language sql stable security definer set search_path = '' as $$
  with buyers as (
    select distinct o.user_id
    from public.orders o
    join public.order_items item on item.order_id = o.id
    join public.products p on p.id = item.product_id and p.active
    where item.product_id = p_product and o.created_at >= now() - interval '90 days'
  )
  select item.product_id
  from buyers b
  join public.orders o on o.user_id = b.user_id
  join public.order_items item on item.order_id = o.id
  join public.products p on p.id = item.product_id and p.active and p.stock > 0
  where item.product_id <> p_product and o.created_at >= now() - interval '90 days'
  group by item.product_id
  having count(distinct b.user_id) >= 2
  order by count(distinct b.user_id) desc, item.product_id
  limit 4;
$$;

revoke execute on function public.get_co_purchases(uuid) from public;
grant execute on function public.get_co_purchases(uuid) to anon, authenticated;
