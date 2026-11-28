create function public.track_event(p_session uuid,p_kind text,p_product uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if p_session is null or p_kind not in ('visit','view','add_to_cart','rec_click','rec_impression') then
    raise exception 'Evento inválido';
  end if;
  if (p_kind='visit') <> (p_product is null)
    or (p_product is not null and not exists(select 1 from public.products where id=p_product and active)) then
    raise exception 'Producto inválido';
  end if;
  if exists(select 1 from public.events where session_id=p_session and product_id is not distinct from p_product
    and kind=p_kind and created_at > now()-interval '20 seconds') then return; end if;
  insert into public.events(session_id,user_id,product_id,kind) values(p_session,actor,p_product,p_kind);
  if actor is not null and p_kind in ('view','add_to_cart') then
    insert into public.interactions(user_id,product_id,kind) values(actor,p_product,p_kind) on conflict do nothing;
  end if;
end;
$$;

create function public.save_interests(p_categories uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if actor is null or cardinality(p_categories) > 20 then raise exception 'Preferencias inválidas'; end if;
  delete from public.interests where user_id=actor;
  insert into public.interests(user_id,category_id) select actor,unnest(p_categories) on conflict do nothing;
end;
$$;

create function public.checkout_orders(p_session uuid,p_request uuid,p_delivery text,p_address text,p_items jsonb)
returns setof uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid(); existing uuid[]; requested record; current_product public.products%rowtype;
  grouped record; new_order uuid; line_count integer;
begin
  if actor is null or not exists(select 1 from public.profiles where id=actor and role='cliente') then
    raise exception 'Inicia sesión como cliente para comprar';
  end if;
  if p_session is null or p_request is null or p_delivery not in ('pickup','shipping') or
     (p_delivery='shipping' and (p_address is null or char_length(btrim(p_address)) not between 8 and 250)) or
     p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 30 then
    raise exception 'Revisa tus datos de despacho y carrito';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text || ':' || p_request::text,0));
  select array_agg(id order by id) into existing from public.orders where user_id=actor and request_id=p_request;
  if existing is not null then return query select unnest(existing); return; end if;
  select count(distinct i.product_id) into line_count from jsonb_to_recordset(p_items) i(product_id uuid,quantity integer);
  if line_count<>jsonb_array_length(p_items) then raise exception 'Los productos deben ser únicos'; end if;
  for requested in select * from jsonb_to_recordset(p_items) i(product_id uuid,quantity integer,expected_price integer) order by product_id loop
    select * into current_product from public.products where id=requested.product_id for update;
    if requested.quantity is null or requested.quantity not between 1 and 20 or not found
       or not current_product.active or current_product.stock<requested.quantity then
      raise exception 'El stock cambió. Revisa las cantidades de tu carrito';
    end if;
    if current_product.price is distinct from requested.expected_price then
      raise exception 'El precio cambió. Actualiza el carrito para confirmar el total';
    end if;
    update public.products set stock=stock-requested.quantity where id=current_product.id;
  end loop;
  for grouped in
    select p.seller_id, sum(p.price::bigint*i.quantity) as subtotal
    from jsonb_to_recordset(p_items) i(product_id uuid,quantity integer)
    join public.products p on p.id=i.product_id group by p.seller_id
  loop
    insert into public.orders(user_id,seller_id,session_id,request_id,delivery,shipping_address,subtotal,shipping_fee,commission,total)
    select actor,grouped.seller_id,p_session,p_request,p_delivery,case when p_delivery='shipping' then btrim(p_address) end,
      grouped.subtotal,fee,grouped.subtotal/10,grouped.subtotal+fee
    from (select case when p_delivery='shipping' and grouped.subtotal<45000 then 3990 else 0 end as fee) f
    returning id into new_order;
    insert into public.order_items(order_id,product_id,name,quantity,unit_price)
    select new_order,p.id,p.name,i.quantity,p.price from jsonb_to_recordset(p_items) i(product_id uuid,quantity integer)
    join public.products p on p.id=i.product_id where p.seller_id=grouped.seller_id;
    insert into public.events(session_id,user_id,product_id,kind)
    select p_session,actor,product_id,'purchase' from public.order_items where order_id=new_order on conflict do nothing;
    insert into public.interactions(user_id,product_id,kind)
    select actor,product_id,'purchase' from public.order_items where order_id=new_order on conflict do nothing;
    return next new_order;
  end loop;
end;
$$;

create function public.set_order_status(p_order uuid,p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.orders set status=p_status where id=p_order and public.owns_seller(seller_id)
      and ((status='paid' and p_status='preparing') or (status='preparing' and p_status='completed'));
  if not found then raise exception 'El pedido no admite ese cambio de estado'; end if;
end;
$$;

create function public.rate_product(p_product uuid,p_rating integer) returns void
language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if actor is null or p_rating is null or p_rating not between 1 and 5
    or not exists(select 1 from public.orders o join public.order_items i on i.order_id=o.id
                  where o.user_id=actor and i.product_id=p_product) then
    raise exception 'La valoración requiere una compra anterior';
  end if;
  insert into public.reviews(user_id,product_id,rating) values(actor,p_product,p_rating)
  on conflict (user_id,product_id) do update set rating=excluded.rating,created_at=now();
end;
$$;

create function public.get_recommendations(user_id uuid default null, p_interests uuid[] default '{}', p_limit integer default 8)
returns table(product_id uuid,content float8,collaborative float8,popularity float8,total float8)
language sql stable security definer set search_path = '' as $$
  with actor as (
    select case when $1=auth.uid() then auth.uid() end as id
  ), eligible as (
    select * from public.catalog_products where stock>0
  ), vector as (
    select i.user_id,i.product_id, sum(case i.kind when 'purchase' then 5 when 'add_to_cart' then 3 else 1 end)::float8 as weight
    from public.interactions i where i.created_at>=now()-interval '90 days' group by i.user_id,i.product_id
  ), norms as (
    select v.user_id,sqrt(sum(v.weight*v.weight)) as magnitude from vector v group by v.user_id
  ), mine as (
    select v.* from vector v join actor a on a.id=v.user_id
  ), neighbors as (
    select v.user_id,least(1,sum(v.weight*m.weight)/(other.magnitude*own.magnitude)) as similarity
    from mine m join vector v on v.product_id=m.product_id and v.user_id<>m.user_id
    join norms own on own.user_id=m.user_id join norms other on other.user_id=v.user_id
    group by v.user_id,other.magnitude,own.magnitude order by similarity desc,v.user_id limit 8
  ), max_weights as (
    select v.user_id,max(v.weight) as maximum from vector v group by v.user_id
  ), collaborative_scores as (
    select v.product_id,sum(n.similarity*v.weight/mw.maximum)/(select sum(similarity) from neighbors) as score
    from neighbors n join vector v on v.user_id=n.user_id join max_weights mw on mw.user_id=n.user_id group by v.product_id
  ), history as (
    select i.product_id, max(case i.kind when 'purchase' then 1.0 else 0.85 end)::float8 as strength
    from public.interactions i join actor a on a.id=i.user_id
    where i.kind in ('purchase','view') and i.created_at>=now()-interval '90 days'
    group by i.product_id
  ), category_preferences as (
    select category_id from public.interests i join actor a on a.id=i.user_id
    union select unnest(coalesce(p_interests,'{}'::uuid[]))
  ), components as (
    select p.id,
      greatest(coalesce((
        select max(h.strength*(.50*(p.category_id=seen.category_id)::int
          + .30*(lower(p.material)=lower(seen.material))::int
          + .20*greatest(0,1-abs(p.price-seen.price)::float8/greatest(p.price,seen.price))))
        from history h join public.products seen on seen.id=h.product_id
      ),0),case when exists(select 1 from category_preferences cp where cp.category_id=p.category_id) then .65 else 0 end)::float8 as c,
      coalesce(cs.score,0)::float8 as cf,
      (0.7*coalesce(p.recent_sales::float8/nullif(max(p.recent_sales) over (),0),0)
        + 0.3*p.recent_rating/5)::float8 as pop
    from eligible p left join collaborative_scores cs on cs.product_id=p.id
  )
  select id,c,cf,pop,.5*c+.3*cf+.2*pop from components
  order by (.5*c+.3*cf+.2*pop) desc,pop desc,id
  limit greatest(1,least(coalesce(p_limit,8),60));
$$;

revoke execute on function public.track_event(uuid,text,uuid),public.save_interests(uuid[]),
  public.checkout_orders(uuid,uuid,text,text,jsonb),public.set_order_status(uuid,text),
  public.rate_product(uuid,integer),public.get_recommendations(uuid,uuid[],integer) from public, anon, authenticated;
grant execute on function public.track_event(uuid,text,uuid),public.get_recommendations(uuid,uuid[],integer) to anon, authenticated;
grant execute on function public.save_interests(uuid[]),public.checkout_orders(uuid,uuid,text,text,jsonb),
  public.set_order_status(uuid,text),public.rate_product(uuid,integer) to authenticated;
