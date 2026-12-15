# ADR-001: Checkout atómico, aislamiento RLS y paridad del recomendador

**Estado:** Aceptado
**Fecha:** 2026-12-15
**Responsable:** Boris Baier (`BorBP`)

## Contexto

Vitrina Araucanía debe ejecutarse en dos modos sin cambiar la interfaz ni los contratos HTTP:

1. **Modo demo local (`lib/store/memory.ts`):** opera en memoria sobre `data/demo.json` para evaluaciones sin dependencias externas.
2. **Modo producción (`lib/store/supabase.ts`):** opera sobre PostgreSQL / Supabase con autenticación, Storage y Row-Level Security (RLS).

Este doble entorno genera tres riesgos concretos:

- **Condiciones de carrera y reintentos en checkout:** dos compras concurrentes sobre la última unidad pueden causar sobreventa o deadlocks al bloquear filas de `public.products`, y un reintento de red tras `POST /api/checkout` puede duplicar pedidos.
- **Superficie RLS y exposición de datos:** políticas con llamadas directas a `auth.uid()`, helpers `SECURITY DEFINER` accesibles a `anon` en `public`, vistas sin filtro de columnas privadas (`sellers.user_id`) o subidas multipart sin tope previo pueden filtrar datos o degradar el rendimiento.
- **Divergencia entre memoria y SQL:** el recomendador híbrido, las co-compras y la analítica RFM podrían arrojar rankings o métricas distintas entre la demo en TypeScript y la base PostgreSQL.

## Decisión

Se adopta la interfaz única `Store` ([`lib/store/types.ts`](../../lib/store/types.ts)) respaldada por un contrato tipado ([`lib/contrato.ts`](../../lib/contrato.ts)) y tres garantías transversales implementadas en [`202612140001_hardening_and_indexes.sql`](../../supabase/migrations/202612140001_hardening_and_indexes.sql), [`lib/comercio.ts`](../../lib/comercio.ts), [`lib/carrito.ts`](../../lib/carrito.ts) y [`lib/algorithms.ts`](../../lib/algorithms.ts).

### 1. Checkout atómico, determinista e idempotente

- **Bloqueo ordenado de inventario:** la RPC `checkout_orders` ordena los ítems por `product_id` antes de ejecutar `SELECT ... FOR UPDATE` sobre `public.products`. Esto serializa compras concurrentes sin inversión de locks y evita deadlocks.
- **Validación de estado y precio esperado:** la función exige `active = true`, `stock >= quantity` y `current_product.price = expected_price`. Cualquier diferencia lanza `SQLSTATE P0001`, que `throwPgError` traduce a HTTP `409` para que la pantalla ofrezca actualizar el carrito antes de cobrar.
- **Idempotencia de punta a punta:** en el cliente, `checkoutRequest` ([`lib/carrito.ts`](../../lib/carrito.ts)) mantiene el mismo `request_id` UUID mientras no cambien los ítems, la entrega ni la dirección. En PostgreSQL, `checkout_orders` toma `pg_advisory_xact_lock` sobre `(actor, p_request)` y se apoya en `unique(user_id, request_id, seller_id)` en `public.orders`. Si el `request_id` ya existe, devuelve los mismos UUID ordenados por `id` sin volver a descontar stock. El adaptador en memoria replica la regla mediante `state.requests`.

### 2. Endurecimiento RLS, esquema `private` y control de medios

- **Aislamiento de helpers `SECURITY DEFINER`:** `private.is_admin()` y `private.current_seller_id()` viven en el esquema `private`, con `REVOKE ALL` para `PUBLIC` y `anon`. Los wrappers heredados en `public` delegan en `private` y quedan revocados para `anon`.
- **Optimización `initPlan` y políticas específicas:** todas las políticas RLS envuelven `auth.uid()` y los helpers en subconsultas `(SELECT ...)` para evitar reevaluación por fila, y separan las operaciones de escritura en `product_images` en lugar de usar `FOR ALL` sobre `SELECT`.
- **Saneamiento de catálogo y subidas:** `public.catalog_products` usa `security_barrier = true` y construye el objeto `seller` de forma explícita omitiendo `sellers.user_id`. En `app/api/[[...path]]/route.ts`, `assertUploadContentLength` rechaza cuerpos mayores a `3 MiB + 128 KiB` con HTTP `413` antes de llamar a `request.formData()`, `parseUpload` verifica bytes mágicos de JPEG/PNG/WebP/AVIF y Storage refuerza el tope `file_size_limit = 3145728` en `product-media`.

### 3. Paridad SQL ↔ TypeScript del recomendador y analítica

- **Fórmula única y verificada en PGlite:** `RECOMMENDER` ([`lib/algorithms.ts`](../../lib/algorithms.ts)) y `public.get_recommendations` comparten pesos exactos (`50 %` contenido, `30 %` KNN coseno de `8` vecinos en ventana de `90` días, `20 %` popularidad), al igual que `coPurchases` y `public.get_co_purchases` (`2` compradores mínimos, hasta `4` piezas activas con stock).
- **Cortocircuito para visitantes anónimos:** en `get_recommendations`, el CTE `vector` verifica `exists (select 1 from actor where id is not null)` antes de recorrer `public.interactions`, evitando escanear 90 días de historial cuando no hay sesión iniciada.
- **Analítica administrativa en SQL:** `public.get_admin_analytics` agrega embudo, ticket promedio, comisión, reactivación histórica, serie de `14` días calendario en `America/Santiago` (inmune a cambios DST) y agregados RFM agrupados por `request_id`, alimentando el mismo `rfmFromCustomers` determinista usado por el modo demo.

## Alternativas consideradas

| Decisión                                                                 | Alternativa descartada                                         | Ventajas de la descartada                       | Motivo de rechazo                                                                                                        |
| ------------------------------------------------------------------------ | -------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Bloqueo `FOR UPDATE` ordenado en SQL                                     | Verificación previa en TypeScript + `UPDATE` simple            | Menor código PL/pgSQL                           | Sufre condiciones de carrera entre lectura y descuento, y deadlocks si dos carritos bloquean productos en orden inverso  |
| Idempotencia con `request_id` + lock transaccional                       | Lock distribuido en Redis o tabla externa                      | Desacopla el estado de idempotencia de Postgres | Suma infraestructura innecesaria para el alcance del proyecto y pierde atomicidad con `orders` y `products`              |
| Helpers en esquema `private` y vistas con columnas explícitas            | Funciones `SECURITY DEFINER` en `public` y `to_jsonb(sellers)` | Menor cantidad de migraciones                   | Expone RPCs internos a `anon` vía PostgREST y filtra `sellers.user_id` en el JSON público del catálogo                   |
| Paridad verificada con PGlite (`paridad-sql.test.ts`, `rls-sql.test.ts`) | Mockear `@supabase/supabase-js` en Vitest                      | Pruebas más rápidas sin Postgres embebido       | Los mocks no ejecutan políticas RLS ni SQL real; la divergencia entre demo y producción pasa inadvertida hasta desplegar |

## Consecuencias

### Positivas

- Las pruebas unitarias y de integración (`tests/unit/paridad-sql.test.ts`, `tests/unit/rls-sql.test.ts`) ejecutan las migraciones SQL reales en WebAssembly (PGlite) con cambio efectivo de rol (`anon`, cliente A/B, vendedor A/B, admin) sin requerir Docker ni red en CI.
- Las reglas comerciales y el ranking de recomendación mantienen coincidencia numérica hasta `1e-9` entre demo y producción.
- La agregación de analítica en PostgreSQL evita descargar filas crudas de `events` y `orders` al servidor Next.js.

### Negativas y mitigaciones

- **Duplicación controlada de reglas:** los umbrales de [`lib/comercio.ts`](../../lib/comercio.ts) y [`lib/algorithms.ts`](../../lib/algorithms.ts) existen tanto en TypeScript como en PL/pgSQL. Para evitar desalineaciones, `tests/unit/comercio.test.ts`, `tests/unit/recomendador.test.ts`, `tests/unit/paridad-sql.test.ts` y `tests/unit/rls-sql.test.ts` fallan el build de CI si los constantes, los rankings o los KPIs divergen.
- **Alcance de la demo sin base externa:** el modo en memoria mantiene el estado en el proceso Node actual; para sesiones compartidas y persistencia entre instancias en la nube corresponde desplegar con Supabase usando el esquema y [`scripts/reset-demo.sql`](../../scripts/reset-demo.sql).
