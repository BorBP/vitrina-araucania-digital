create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  role text not null default 'cliente' check (role in ('cliente','vendedor','admin'))
);
create table public.categories (
  id uuid primary key default gen_random_uuid(), slug text not null unique, name text not null,
  description text not null, color text not null
);
create table public.sellers (
  id uuid primary key default gen_random_uuid(), user_id uuid not null unique references public.profiles(id),
  name text not null, artisan text not null, commune text not null, story text not null, image text not null,
  featured boolean not null default false,
  origen text not null check (origen in ('ex_locatario_mercado','artesano_regional','emprendedor')),
  local_number integer not null unique check (local_number > 0),
  historical_stall integer check (historical_stall > 0 and origen = 'ex_locatario_mercado'),
  sector text not null check (char_length(sector) between 1 and 100),
  is_demo boolean not null default false
);
create table public.products (
  id uuid primary key default gen_random_uuid(), seller_id uuid not null references public.sellers(id),
  category_id uuid not null references public.categories(id), slug text not null unique,
  name text not null check (char_length(name) between 1 and 120),
  description text not null check (char_length(description) between 1 and 3000),
  material text not null check (char_length(material) between 1 and 100),
  price integer not null check (price between 1 and 10000000),
  stock integer not null check (stock between 0 and 100000),
  image text not null, active boolean not null default true
);
create table public.product_price_history (
  id bigint generated always as identity primary key,
  product_id uuid not null references public.products(id) on delete cascade,
  price integer not null check (price > 0), changed_at timestamptz not null default now(),
  unique(product_id,changed_at)
);
create index product_price_latest on public.product_price_history (product_id,changed_at desc);
create table public.product_images (
  product_id uuid not null references public.products(id) on delete cascade, url text not null,
  position integer not null check (position >= 0), primary key(product_id,position)
);
create table public.orders (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id),
  seller_id uuid not null references public.sellers(id), session_id uuid not null, request_id uuid,
  delivery text not null check (delivery in ('pickup','shipping')), shipping_address text,
  subtotal bigint not null check (subtotal > 0), shipping_fee integer not null check (shipping_fee >= 0),
  commission bigint not null check (commission between 0 and subtotal),
  total bigint not null check (total = subtotal + shipping_fee),
  status text not null default 'paid' check (status in ('paid','preparing','completed')),
  created_at timestamptz not null default now(),
  check ((delivery = 'shipping') = (shipping_address is not null)),
  unique(user_id,request_id,seller_id)
);
create table public.order_items (
  order_id uuid not null references public.orders(id), product_id uuid not null references public.products(id),
  name text not null, quantity integer not null check (quantity > 0), unit_price integer not null check (unit_price > 0),
  primary key(order_id,product_id)
);
create table public.interactions (
  id bigint generated always as identity primary key, user_id uuid not null references public.profiles(id) on delete cascade,
  product_id uuid not null references public.products(id), kind text not null check (kind in ('view','add_to_cart','purchase')),
  created_at timestamptz not null default now(), unique(user_id,product_id,kind,created_at)
);
create table public.reviews (
  user_id uuid not null references public.profiles(id) on delete cascade,
  product_id uuid not null references public.products(id), rating integer not null check (rating between 1 and 5),
  created_at timestamptz not null default now(), primary key(user_id,product_id)
);
create table public.events (
  id bigint generated always as identity primary key, session_id uuid not null,
  user_id uuid references public.profiles(id) on delete set null, product_id uuid references public.products(id),
  kind text not null check (kind in ('visit','view','add_to_cart','purchase','rec_click','rec_impression')),
  created_at timestamptz not null default now(), unique nulls not distinct(session_id,product_id,kind,created_at)
);
create table public.interests (
  user_id uuid not null references public.profiles(id) on delete cascade,
  category_id uuid not null references public.categories(id), primary key(user_id,category_id)
);
create index products_category on public.products(category_id) where active;
create index products_seller on public.products(seller_id);
create index orders_seller_date on public.orders(seller_id, created_at desc);
create index orders_customer_date on public.orders(user_id, created_at desc);
create index items_product on public.order_items(product_id);
create index interactions_time on public.interactions(created_at desc);
create index events_time on public.events(created_at desc);
create index reviews_product_time on public.reviews(product_id, created_at desc);

create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id,name) values (new.id, left(coalesce(nullif(btrim(new.raw_user_meta_data->>'name'),''),'Cliente'),100));
  return new;
end;
$$;
create trigger new_vitrina_user after insert on auth.users for each row execute function public.handle_new_user();
create function public.record_previous_price() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.product_price_history(product_id,price) values(old.id,old.price) on conflict do nothing;
  return new;
end;
$$;
create trigger product_price_changed before update of price on public.products for each row
  when (old.price is distinct from new.price and old.active) execute function public.record_previous_price();
revoke execute on function public.record_previous_price() from public, anon, authenticated;
create function public.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;
create function public.owns_seller(seller uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.sellers s join public.profiles p on p.id=s.user_id
    where s.id=seller and s.user_id=auth.uid() and p.role='vendedor');
$$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.is_admin(), public.owns_seller(uuid) from public;
grant execute on function public.is_admin(), public.owns_seller(uuid) to anon, authenticated;

alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.sellers enable row level security;
alter table public.products enable row level security;
alter table public.product_images enable row level security;
alter table public.product_price_history enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.interactions enable row level security;
alter table public.reviews enable row level security;
alter table public.events enable row level security;
alter table public.interests enable row level security;

revoke all on table public.profiles, public.categories, public.sellers, public.products, public.product_images,
  public.orders, public.order_items, public.interactions, public.reviews, public.events, public.interests, public.product_price_history from anon, authenticated;
grant select on public.categories, public.sellers, public.products, public.product_images to anon, authenticated;
grant select on public.profiles, public.orders, public.order_items, public.interactions, public.reviews, public.events, public.interests to authenticated;
grant insert (seller_id,category_id,slug,name,description,material,price,stock,image,active) on public.products to authenticated;
grant update (category_id,name,description,material,price,stock,image,active) on public.products to authenticated;
grant insert, update, delete on public.product_images to authenticated;

create policy profile_read on public.profiles for select to authenticated using (id=(select auth.uid()) or (select public.is_admin()));
create policy category_read on public.categories for select using (true);
create policy seller_read on public.sellers for select using (true);
create policy product_read on public.products for select using (active or public.owns_seller(seller_id) or (select public.is_admin()));
create policy product_create on public.products for insert to authenticated with check (public.owns_seller(seller_id));
create policy product_update on public.products for update to authenticated using (public.owns_seller(seller_id)) with check (public.owns_seller(seller_id));
create policy image_read on public.product_images for select using (exists(select 1 from public.products p where p.id=product_id));
create policy image_write on public.product_images for all to authenticated
  using (exists(select 1 from public.products p where p.id=product_id and public.owns_seller(p.seller_id)))
  with check (exists(select 1 from public.products p where p.id=product_id and public.owns_seller(p.seller_id)));
create policy order_read on public.orders for select to authenticated
  using (user_id=(select auth.uid()) or public.owns_seller(seller_id) or (select public.is_admin()));
create policy item_read on public.order_items for select to authenticated using (exists(select 1 from public.orders o where o.id=order_id));
create policy interaction_read on public.interactions for select to authenticated using (user_id=(select auth.uid()));
create policy review_read on public.reviews for select to authenticated using (user_id=(select auth.uid()));
create policy event_read on public.events for select to authenticated using ((select public.is_admin()));
create policy interest_read on public.interests for select to authenticated using (user_id=(select auth.uid()));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('product-media','product-media',true,5242880,array['image/jpeg','image/png','image/webp','image/avif'])
on conflict (id) do nothing;
create policy product_media_read on storage.objects for select using (bucket_id='product-media');
create policy product_media_upload on storage.objects for insert to authenticated with check (
  bucket_id='product-media' and (storage.foldername(name))[1]=(select auth.uid())::text
  and exists(select 1 from public.sellers s where public.owns_seller(s.id)));
create policy product_media_remove on storage.objects for delete to authenticated using (
  bucket_id='product-media' and (storage.foldername(name))[1]=(select auth.uid())::text
  and exists(select 1 from public.sellers s where public.owns_seller(s.id)));

-- Vista de lectura pública. Solo expone productos activos y agregados históricos.
create view public.catalog_products with (security_barrier=true) as
with sale_stats as (
  select oi.product_id,
    count(distinct o.user_id) filter(where o.created_at >= now()-interval '7 days')::integer as weekly_buyers,
    sum(oi.quantity)::integer as recent_sales
  from public.order_items oi join public.orders o on o.id=oi.order_id
  where o.created_at >= now()-interval '30 days' group by oi.product_id
), rating_stats as (
  select product_id,avg(rating)::float8 as avg_rating,count(*)::integer as rating_count
  from public.reviews where created_at >= now()-interval '30 days' group by product_id
), photo_list as (
  select product_id,array_agg(url order by position) as images from public.product_images group by product_id
)
select p.*,
  case when previous.price>p.price then previous.price end as reference_price,
  to_jsonb(s) as seller, to_jsonb(c) as category,
  coalesce(array(select photo.url from unnest(array[p.image] || coalesce(ph.images,array[]::text[])) with ordinality photo(url,i)
     group by photo.url order by min(photo.i)),array[p.image]) as images,
  coalesce(st.weekly_buyers,0) as weekly_buyers, coalesce(st.recent_sales,0) as recent_sales,
  coalesce(rt.avg_rating,0) as recent_rating, coalesce(rt.rating_count,0) as rating_count
from public.products p join public.sellers s on s.id=p.seller_id join public.categories c on c.id=p.category_id
left join sale_stats st on st.product_id=p.id left join rating_stats rt on rt.product_id=p.id
left join photo_list ph on ph.product_id=p.id
left join lateral (
  select price from public.product_price_history h
  where h.product_id=p.id and h.changed_at>=now()-interval '30 days'
  order by h.changed_at desc limit 1
) previous on true
where p.active;
grant select on public.catalog_products to anon, authenticated;
