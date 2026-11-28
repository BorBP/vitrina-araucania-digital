-- Origen de cada local y referencia al modelo de realidad aumentada de una pieza.
alter table public.sellers drop constraint sellers_origen_check;
alter table public.sellers drop constraint sellers_check;
update public.sellers set origen = 'artesano_regional' where origen = 'emprendedor';
alter table public.sellers add constraint sellers_origen_check
  check (origen in ('ex_locatario_mercado', 'artesano_regional'));
alter table public.sellers add constraint sellers_historical_stall_check
  check (historical_stall is null or
    (historical_stall > 0 and origen = 'ex_locatario_mercado'));

alter table public.products add column model_url text
  check (model_url ~ '^/modelos/[a-z0-9-]+[.]glb$');
