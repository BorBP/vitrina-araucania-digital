-- Reemplaza únicamente las ilustraciones originales de los datos de muestra.
-- Conserva fotografías subidas por vendedores y filas ajenas a la semilla.
begin;

with fotos as (
  select ('00000000-0000-4004-8000-' || lpad(n::text, 12, '0'))::uuid as id,
         'pieza-' || n as base
  from generate_series(1, 60) as n
)
update public.products as p
set image = '/fotos/' || f.base || '.webp'
from fotos as f
where p.id = f.id
  and p.image = '/art/' || f.base || '.svg';

with fotos as (
  select ('00000000-0000-4004-8000-' || lpad(n::text, 12, '0'))::uuid as product_id,
         'pieza-' || n || sufijo as base,
         position
  from generate_series(1, 60) as n
  cross join (values (0, ''), (1, '-detalle')) as vistas(position, sufijo)
)
update public.product_images as i
set url = '/fotos/' || f.base || '.webp'
from fotos as f
where i.product_id = f.product_id
  and i.position = f.position
  and i.url = '/art/' || f.base || '.svg';

with fotos as (
  select ('00000000-0000-4003-8000-' || lpad(n::text, 12, '0'))::uuid as id,
         n
  from generate_series(1, 12) as n
)
update public.sellers as s
set image = '/fotos/local-' || f.n || '.webp'
from fotos as f
where s.id = f.id
  and s.image = '/art/taller-' || f.n || '.svg';

commit;
