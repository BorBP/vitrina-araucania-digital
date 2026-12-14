-- Restauración periódica del proyecto Supabase exclusivo de demostración (R14 / T029).
-- Limpia registros generados por visitantes y prepara la base para recargar supabase/seed.sql.
-- Uso recomendado (ejecutar SOLO contra el proyecto Supabase de demo, nunca con datos reales):
--   psql "$SUPABASE_DEMO_DB_URL" -v ON_ERROR_STOP=1 -f scripts/reset-demo.sql -f supabase/seed.sql

begin;

-- 1. Vacía tablas de operación y catálogo conservando la estructura y políticas RLS.
truncate table
  public.order_items,
  public.orders,
  public.interactions,
  public.events,
  public.reviews,
  public.interests,
  public.product_price_history,
  public.product_images,
  public.products,
  public.sellers,
  public.categories
restart identity cascade;

-- 2. Elimina cuentas ad-hoc creadas por visitantes; conserva las cuentas ficticias @vitrina.example.
delete from auth.users
where email is null
   or email not like '%@vitrina.example';

-- 3. Limpia archivos subidos al bucket público de prueba durante sesiones de demostración.
do $$
begin
  if to_regclass('storage.objects') is not null then
    delete from storage.objects where bucket_id = 'product-media';
  end if;
end
$$;

commit;
