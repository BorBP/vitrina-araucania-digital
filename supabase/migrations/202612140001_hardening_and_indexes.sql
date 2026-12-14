-- Endurecimiento de esquema, índices de rendimiento/FK, RLS en esquema privado,
-- vista catalog_products saneada (con model_url y sin user_id) y RPC de analítica admin.

-- 1. Índices faltantes de ventanas temporales, claves foráneas y deduplicación.
create index if not exists orders_created_at_idx
  on public.orders (created_at desc)
  include (id, user_id, seller_id, request_id, subtotal, total, commission);

create index if not exists reviews_created_at_idx
  on public.reviews (created_at desc)
  include (product_id, rating);

create index if not exists interactions_user_time_idx
  on public.interactions (user_id, created_at desc)
  include (product_id, kind);

create index if not exists interactions_product_idx
  on public.interactions (product_id);

create index if not exists events_user_id_idx
  on public.events (user_id);

create index if not exists events_product_id_idx
  on public.events (product_id);

create index if not exists events_dedupe_idx
  on public.events (session_id, kind, created_at desc)
  include (product_id);

create index if not exists interests_category_idx
  on public.interests (category_id);

create index if not exists products_active_stock_idx
  on public.products (id)
  where active and stock > 0;

-- 2. Integridad de esquema: puesto histórico único y URLs seguras de imágenes.
create unique index if not exists sellers_historical_stall_uidx
  on public.sellers (historical_stall)
  where historical_stall is not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.products'::regclass
      and conname = 'products_image_safe_url_check'
  ) then
    alter table public.products
      add constraint products_image_safe_url_check
      check (
        image ~* '^(/fotos/[a-z0-9-]+\.webp|/art/[a-z0-9-]+\.svg|https?://[^[:space:]]+/storage/v1/object/public/product-media/[^[:space:]]+)$'
      );
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.product_images'::regclass
      and conname = 'product_images_url_safe_check'
  ) then
    alter table public.product_images
      add constraint product_images_url_safe_check
      check (
        url ~* '^(/fotos/[a-z0-9-]+\.webp|/art/[a-z0-9-]+\.svg|https?://[^[:space:]]+/storage/v1/object/public/product-media/[^[:space:]]+)$'
      );
  end if;
end
$$;

-- 3. Vista pública de catálogo: incluye model_url y omite sellers.user_id.
drop view if exists public.catalog_products;
create view public.catalog_products with (security_barrier = true) as
with sale_stats as (
  select
    oi.product_id,
    count(distinct o.user_id) filter (where o.created_at >= now() - interval '7 days')::integer as weekly_buyers,
    sum(oi.quantity)::integer as recent_sales
  from public.order_items oi
  join public.orders o on o.id = oi.order_id
  where o.created_at >= now() - interval '30 days'
  group by oi.product_id
),
rating_stats as (
  select
    product_id,
    avg(rating)::float8 as avg_rating,
    count(*)::integer as rating_count
  from public.reviews
  where created_at >= now() - interval '30 days'
  group by product_id
),
photo_list as (
  select
    product_id,
    array_agg(url order by position) as images
  from public.product_images
  group by product_id
)
select
  p.id,
  p.seller_id,
  p.category_id,
  p.slug,
  p.name,
  p.description,
  p.material,
  p.price,
  p.stock,
  p.image,
  p.active,
  p.model_url,
  case when previous.price > p.price then previous.price end as reference_price,
  jsonb_build_object(
    'id', s.id,
    'name', s.name,
    'artisan', s.artisan,
    'commune', s.commune,
    'story', s.story,
    'image', s.image,
    'featured', s.featured,
    'origen', s.origen,
    'local_number', s.local_number,
    'historical_stall', s.historical_stall,
    'sector', s.sector,
    'is_demo', s.is_demo
  ) as seller,
  to_jsonb(c) as category,
  coalesce(
    array(
      select photo.url
      from unnest(array[p.image] || coalesce(ph.images, array[]::text[])) with ordinality photo(url, i)
      group by photo.url
      order by min(photo.i)
    ),
    array[p.image]
  ) as images,
  coalesce(st.weekly_buyers, 0) as weekly_buyers,
  coalesce(st.recent_sales, 0) as recent_sales,
  coalesce(rt.avg_rating, 0) as recent_rating,
  coalesce(rt.rating_count, 0) as rating_count
from public.products p
join public.sellers s on s.id = p.seller_id
join public.categories c on c.id = p.category_id
left join sale_stats st on st.product_id = p.id
left join rating_stats rt on rt.product_id = p.id
left join photo_list ph on ph.product_id = p.id
left join lateral (
  select h.price
  from public.product_price_history h
  where h.product_id = p.id
    and h.changed_at >= now() - interval '30 days'
  order by h.changed_at desc
  limit 1
) previous on true
where p.active;

grant select on public.catalog_products to anon, authenticated;

-- 4. Esquema privado para helpers SECURITY DEFINER y optimización de políticas RLS.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
  );
$$;

create or replace function private.current_seller_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.id
  from public.sellers s
  join public.profiles p on p.id = s.user_id
  where s.user_id = (select auth.uid())
    and p.role = 'vendedor'
  limit 1;
$$;

revoke execute on function private.is_admin(), private.current_seller_id() from public, anon;
grant execute on function private.is_admin(), private.current_seller_id() to authenticated;

-- Revoca acceso innecesario a helpers heredados para anon y los delega al esquema privado.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_admin();
$$;

create or replace function public.owns_seller(seller uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select seller is not null and seller = private.current_seller_id();
$$;

revoke execute on function public.is_admin(), public.owns_seller(uuid) from public, anon;
grant execute on function public.is_admin(), public.owns_seller(uuid) to authenticated;

-- Políticas RLS optimizadas: cada helper va envuelto en SELECT (initPlan) y sin
-- políticas FOR ALL duplicadas sobre SELECT.
drop policy if exists profile_read on public.profiles;
create policy profile_read on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));

drop policy if exists product_read on public.products;
drop policy if exists product_read_anon on public.products;
drop policy if exists product_read_auth on public.products;
create policy product_read_anon on public.products
  for select to anon
  using (active);
create policy product_read_auth on public.products
  for select to authenticated
  using (
    active
    or seller_id = (select private.current_seller_id())
    or (select private.is_admin())
  );

drop policy if exists product_create on public.products;
create policy product_create on public.products
  for insert to authenticated
  with check (seller_id = (select private.current_seller_id()));

drop policy if exists product_update on public.products;
create policy product_update on public.products
  for update to authenticated
  using (seller_id = (select private.current_seller_id()))
  with check (seller_id = (select private.current_seller_id()));

drop policy if exists image_write on public.product_images;
drop policy if exists image_insert on public.product_images;
drop policy if exists image_update on public.product_images;
drop policy if exists image_delete on public.product_images;
create policy image_insert on public.product_images
  for insert to authenticated
  with check (
    exists (
      select 1
      from public.products p
      where p.id = product_id
        and p.seller_id = (select private.current_seller_id())
    )
  );
create policy image_update on public.product_images
  for update to authenticated
  using (
    exists (
      select 1
      from public.products p
      where p.id = product_id
        and p.seller_id = (select private.current_seller_id())
    )
  )
  with check (
    exists (
      select 1
      from public.products p
      where p.id = product_id
        and p.seller_id = (select private.current_seller_id())
    )
  );
create policy image_delete on public.product_images
  for delete to authenticated
  using (
    exists (
      select 1
      from public.products p
      where p.id = product_id
        and p.seller_id = (select private.current_seller_id())
    )
  );

drop policy if exists order_read on public.orders;
create policy order_read on public.orders
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or seller_id = (select private.current_seller_id())
    or (select private.is_admin())
  );

drop policy if exists event_read on public.events;
create policy event_read on public.events
  for select to authenticated
  using ((select private.is_admin()));

-- Alinea el límite del bucket product-media a 3 MiB y actualiza sus políticas RLS.
do $$
begin
  if to_regclass('storage.buckets') is not null then
    update storage.buckets
    set file_size_limit = 3145728
    where id = 'product-media';
  end if;

  if to_regclass('storage.objects') is not null then
    drop policy if exists product_media_upload on storage.objects;
    drop policy if exists product_media_remove on storage.objects;

    create policy product_media_upload on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'product-media'
        and (storage.foldername(name))[1] = (select auth.uid())::text
        and (select private.current_seller_id()) is not null
      );

    create policy product_media_remove on storage.objects
      for delete to authenticated
      using (
        bucket_id = 'product-media'
        and (storage.foldername(name))[1] = (select auth.uid())::text
        and (select private.current_seller_id()) is not null
      );
  end if;
end
$$;

-- 5. Endurecimiento de RPCs: track_event, save_interests, checkout_orders, set_order_status, rate_product y get_recommendations.
create or replace function public.save_interests(p_categories uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
begin
  if actor is null then
    raise exception 'Inicia sesión para guardar preferencias' using errcode = '42501';
  end if;

  if p_categories is null or cardinality(p_categories) > 20 then
    raise exception 'Preferencias inválidas' using errcode = '22023';
  end if;

  delete from public.interests where user_id = actor;
  insert into public.interests (user_id, category_id)
  select actor, unnest(p_categories)
  on conflict do nothing;
end;
$$;

create or replace function public.checkout_orders(
  p_session uuid,
  p_request uuid,
  p_delivery text,
  p_address text,
  p_items jsonb
)
returns setof uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  existing uuid[];
  created_ids uuid[] := array[]::uuid[];
  requested record;
  current_product public.products%rowtype;
  grouped record;
  new_order uuid;
  line_count integer;
begin
  if actor is null
    or not exists (
      select 1 from public.profiles where id = actor and role = 'cliente'
    )
  then
    raise exception 'Inicia sesión como cliente para comprar' using errcode = '42501';
  end if;

  if p_session is null
    or p_request is null
    or p_delivery not in ('pickup', 'shipping')
    or (p_delivery = 'shipping' and (p_address is null or char_length(btrim(p_address)) not between 8 and 250))
    or p_items is null
    or jsonb_typeof(p_items) <> 'array'
    or jsonb_array_length(p_items) not between 1 and 30
  then
    raise exception 'Revisa tus datos de despacho y carrito' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(actor::text || ':' || p_request::text, 0));

  select array_agg(id order by id)
  into existing
  from public.orders
  where user_id = actor
    and request_id = p_request;

  if existing is not null then
    return query select unnest(existing);
    return;
  end if;

  select count(distinct i.product_id)
  into line_count
  from jsonb_to_recordset(p_items) i(product_id uuid, quantity integer);

  if line_count <> jsonb_array_length(p_items) then
    raise exception 'Los productos deben ser únicos' using errcode = '22023';
  end if;

  for requested in
    select *
    from jsonb_to_recordset(p_items) i(product_id uuid, quantity integer, expected_price integer)
    order by product_id
  loop
    if requested.product_id is null
      or requested.quantity is null
      or requested.quantity not between 1 and 20
    then
      raise exception 'El stock cambió. Revisa las cantidades de tu carrito' using errcode = '22023';
    end if;

    select *
    into current_product
    from public.products
    where id = requested.product_id
    for update;

    if not found
      or not current_product.active
      or current_product.stock < requested.quantity
    then
      raise exception 'El stock cambió. Revisa las cantidades de tu carrito' using errcode = 'P0001';
    end if;

    if current_product.price is distinct from requested.expected_price then
      raise exception 'El precio cambió. Actualiza el carrito para confirmar el total' using errcode = 'P0001';
    end if;

    update public.products
    set stock = stock - requested.quantity
    where id = current_product.id;
  end loop;

  for grouped in
    select p.seller_id, sum(p.price::bigint * i.quantity) as subtotal
    from jsonb_to_recordset(p_items) i(product_id uuid, quantity integer)
    join public.products p on p.id = i.product_id
    group by p.seller_id
    order by p.seller_id
  loop
    insert into public.orders (
      user_id,
      seller_id,
      session_id,
      request_id,
      delivery,
      shipping_address,
      subtotal,
      shipping_fee,
      commission,
      total
    )
    select
      actor,
      grouped.seller_id,
      p_session,
      p_request,
      p_delivery,
      case when p_delivery = 'shipping' then btrim(p_address) end,
      grouped.subtotal,
      f.fee,
      grouped.subtotal / 10,
      grouped.subtotal + f.fee
    from (
      select case when p_delivery = 'shipping' and grouped.subtotal < 45000 then 3990 else 0 end as fee
    ) f
    returning id into new_order;

    insert into public.order_items (order_id, product_id, name, quantity, unit_price)
    select new_order, p.id, p.name, i.quantity, p.price
    from jsonb_to_recordset(p_items) i(product_id uuid, quantity integer)
    join public.products p on p.id = i.product_id
    where p.seller_id = grouped.seller_id;

    insert into public.events (session_id, user_id, product_id, kind)
    select p_session, actor, product_id, 'purchase'
    from public.order_items
    where order_id = new_order
    on conflict do nothing;

    insert into public.interactions (user_id, product_id, kind)
    select actor, product_id, 'purchase'
    from public.order_items
    where order_id = new_order
    on conflict do nothing;

    created_ids := array_append(created_ids, new_order);
  end loop;

  -- Orden determinista igual al del reintento idempotente (order by id).
  return query
    select id
    from unnest(created_ids) as id
    order by id;
end;
$$;

create or replace function public.rate_product(p_product uuid, p_rating integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
begin
  if p_product is null or p_rating is null or p_rating not between 1 and 5 then
    raise exception 'Selecciona una valoración entre 1 y 5' using errcode = '22023';
  end if;

  if actor is null
    or not exists (
      select 1
      from public.orders o
      join public.order_items i on i.order_id = o.id
      where o.user_id = actor
        and i.product_id = p_product
    )
  then
    raise exception 'La valoración requiere una compra anterior' using errcode = '42501';
  end if;

  insert into public.reviews (user_id, product_id, rating)
  values (actor, p_product, p_rating)
  on conflict (user_id, product_id) do update
  set rating = excluded.rating,
      created_at = now();
end;
$$;

create or replace function public.track_event(
  p_session uuid,
  p_kind text,
  p_product uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
begin
  if p_session is null
    or p_kind not in ('visit', 'view', 'add_to_cart', 'rec_click', 'rec_impression')
  then
    raise exception 'Evento inválido' using errcode = '22023';
  end if;

  if (p_kind = 'visit') <> (p_product is null) then
    raise exception 'Producto inválido' using errcode = '22023';
  end if;

  -- Ignora piezas archivadas o inexistentes para no producir errores 500 en telemetría.
  if p_product is not null
    and not exists (select 1 from public.products where id = p_product and active)
  then
    return;
  end if;

  if exists (
    select 1
    from public.events
    where session_id = p_session
      and product_id is not distinct from p_product
      and kind = p_kind
      and created_at > now() - interval '20 seconds'
  ) then
    return;
  end if;

  insert into public.events (session_id, user_id, product_id, kind)
  values (p_session, actor, p_product, p_kind)
  on conflict do nothing;

  if actor is not null and p_kind in ('view', 'add_to_cart') then
    insert into public.interactions (user_id, product_id, kind)
    values (actor, p_product, p_kind)
    on conflict do nothing;
  end if;
end;
$$;

create or replace function public.set_order_status(p_order uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.orders
  set status = p_status
  where id = p_order
    and seller_id = (select private.current_seller_id())
    and (
      (status = 'paid' and p_status = 'preparing')
      or (status = 'preparing' and p_status = 'completed')
    );

  if not found then
    raise exception 'El pedido no admite ese cambio de estado' using errcode = 'P0001';
  end if;
end;
$$;

create or replace function public.get_recommendations(
  user_id uuid default null,
  p_interests uuid[] default '{}',
  p_limit integer default 8
)
returns table(
  product_id uuid,
  content float8,
  collaborative float8,
  popularity float8,
  total float8
)
language sql
stable
security definer
set search_path = ''
as $$
  with actor as (
    select case when $1 = (select auth.uid()) then (select auth.uid()) end as id
  ),
  eligible as (
    select * from public.catalog_products where stock > 0
  ),
  -- Cortocircuito: para visitantes anónimos se evita escanear interacciones de 90 días.
  vector as (
    select
      i.user_id,
      i.product_id,
      sum(case i.kind when 'purchase' then 5 when 'add_to_cart' then 3 else 1 end)::float8 as weight
    from public.interactions i
    where exists (select 1 from actor where id is not null)
      and i.created_at >= now() - interval '90 days'
    group by i.user_id, i.product_id
  ),
  norms as (
    select v.user_id, sqrt(sum(v.weight * v.weight)) as magnitude
    from vector v
    group by v.user_id
  ),
  mine as (
    select v.* from vector v join actor a on a.id = v.user_id
  ),
  neighbors as (
    select
      v.user_id,
      least(1, sum(v.weight * m.weight) / (other.magnitude * own.magnitude)) as similarity
    from mine m
    join vector v on v.product_id = m.product_id and v.user_id <> m.user_id
    join norms own on own.user_id = m.user_id
    join norms other on other.user_id = v.user_id
    group by v.user_id, other.magnitude, own.magnitude
    order by similarity desc, v.user_id
    limit 8
  ),
  max_weights as (
    select v.user_id, max(v.weight) as maximum
    from vector v
    group by v.user_id
  ),
  collaborative_scores as (
    select
      v.product_id,
      sum(n.similarity * v.weight / mw.maximum) / nullif((select sum(similarity) from neighbors), 0) as score
    from neighbors n
    join vector v on v.user_id = n.user_id
    join max_weights mw on mw.user_id = n.user_id
    group by v.product_id
  ),
  history as (
    select
      i.product_id,
      max(case i.kind when 'purchase' then 1.0 else 0.85 end)::float8 as strength
    from public.interactions i
    join actor a on a.id = i.user_id
    where i.kind in ('purchase', 'view')
      and i.created_at >= now() - interval '90 days'
    group by i.product_id
  ),
  category_preferences as (
    select category_id from public.interests i join actor a on a.id = i.user_id
    union
    select unnest(coalesce(p_interests[1:20], '{}'::uuid[]))
  ),
  components as (
    select
      p.id,
      greatest(
        coalesce((
          select max(
            h.strength * (
              .50 * (p.category_id = seen.category_id)::int
              + .30 * (lower(p.material) = lower(seen.material))::int
              + .20 * greatest(0, 1 - abs(p.price - seen.price)::float8 / greatest(p.price, seen.price))
            )
          )
          from history h
          join public.products seen on seen.id = h.product_id
        ), 0),
        case
          when exists (select 1 from category_preferences cp where cp.category_id = p.category_id)
            then .65
          else 0
        end
      )::float8 as c,
      coalesce(cs.score, 0)::float8 as cf,
      (
        0.7 * coalesce(p.recent_sales::float8 / nullif(max(p.recent_sales) over (), 0), 0)
        + 0.3 * p.recent_rating / 5
      )::float8 as pop
    from eligible p
    left join collaborative_scores cs on cs.product_id = p.id
  )
  select id, c, cf, pop, .5 * c + .3 * cf + .2 * pop
  from components
  order by (.5 * c + .3 * cf + .2 * pop) desc, pop desc, id
  limit greatest(1, least(coalesce(p_limit, 8), 60));
$$;

-- 6. RPC de analítica administrativa en SQL: evita descargar tablas crudas al servidor Next.
create or replace function public.get_admin_analytics(p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_days integer := greatest(1, least(coalesce(p_days, 30), 365));
  v_since timestamptz := now() - make_interval(days => v_days);
  v_result jsonb;
begin
  if not (select private.is_admin()) then
    raise exception 'Acceso restringido a administradores' using errcode = '42501';
  end if;

  with event_window as (
    select session_id, kind
    from public.events
    where created_at >= v_since
  ),
  funnel as (
    select
      count(distinct session_id) filter (where kind in ('visit', 'view', 'add_to_cart', 'purchase'))::integer as sessions,
      count(distinct session_id) filter (where kind = 'add_to_cart')::integer as carts,
      count(distinct session_id) filter (where kind = 'purchase')::integer as purchases,
      count(*) filter (where kind = 'rec_impression')::integer as impressions,
      count(*) filter (where kind = 'rec_click')::integer as clicks
    from event_window
  ),
  abandoned as (
    select count(distinct c.session_id)::integer as count
    from event_window c
    where c.kind = 'add_to_cart'
      and not exists (
        select 1
        from event_window p
        where p.kind = 'purchase'
          and p.session_id = c.session_id
      )
  ),
  order_kpis as (
    select
      coalesce(sum(commission), 0)::bigint as commission,
      coalesce(round(avg(total) filter (where created_at >= v_since)), 0)::bigint as ticket
    from public.orders
  ),
  seller_kpis as (
    select
      count(*) filter (where s.origen = 'ex_locatario_mercado')::integer as historical_sellers,
      count(*) filter (
        where s.origen = 'ex_locatario_mercado'
          and exists (select 1 from public.orders o where o.seller_id = s.id)
      )::integer as reactivated
    from public.sellers s
  ),
  -- Serie diaria de 14 días calendario en America/Santiago (inmune a cambios DST de 23h/25h).
  anchor as (
    select (now() at time zone 'America/Santiago')::date as today
  ),
  days as (
    select generate_series(
      (select today from anchor) - 13,
      (select today from anchor),
      interval '1 day'
    )::date as day
  ),
  daily_sales as (
    select
      (o.created_at at time zone 'America/Santiago')::date as day,
      count(*)::integer as orders,
      coalesce(sum(o.total), 0)::bigint as sales
    from public.orders o
    where o.created_at >= v_since
    group by 1
  ),
  daily_series as (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'day', to_char(d.day, 'YYYY-MM-DD'),
          'orders', coalesce(ds.orders, 0),
          'sales', coalesce(ds.sales, 0)
        )
        order by d.day
      ),
      '[]'::jsonb
    ) as series
    from days d
    left join daily_sales ds on ds.day = d.day
  ),
  -- Agregados RFM de 90 días por cliente agrupando compras multivendedor por request_id.
  rfm_customers as (
    select
      o.user_id,
      greatest(0, floor(extract(epoch from (now() - max(o.created_at))) / 86400))::integer as recency,
      count(distinct coalesce(o.request_id, o.id))::integer as frequency,
      sum(o.subtotal)::bigint as monetary
    from public.orders o
    where o.created_at >= now() - interval '90 days'
    group by o.user_id
  ),
  rfm_json as (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'user_id', r.user_id,
          'recency', r.recency,
          'frequency', r.frequency,
          'monetary', r.monetary
        )
        order by r.recency asc, r.frequency desc, r.monetary desc, r.user_id asc
      ),
      '[]'::jsonb
    ) as rows
    from rfm_customers r
  )
  select jsonb_build_object(
    'sessions', f.sessions,
    'purchases', f.purchases,
    'carts', f.carts,
    'impressions', f.impressions,
    'clicks', f.clicks,
    'conversion', case when f.sessions > 0 then f.purchases::float8 / f.sessions else 0 end,
    'abandonment', case when f.carts > 0 then a.count::float8 / f.carts else 0 end,
    'ctr', case when f.impressions > 0 then f.clicks::float8 / f.impressions else 0 end,
    'ticket', ok.ticket,
    'commission', ok.commission,
    'reactivated', sk.reactivated,
    'historicalSellers', sk.historical_sellers,
    'daily', ds.series,
    'rfm', rj.rows
  )
  into v_result
  from funnel f
  cross join abandoned a
  cross join order_kpis ok
  cross join seller_kpis sk
  cross join daily_series ds
  cross join rfm_json rj;

  return v_result;
end;
$$;

revoke execute on function public.get_admin_analytics(integer) from public, anon, authenticated;
grant execute on function public.get_admin_analytics(integer) to authenticated;
