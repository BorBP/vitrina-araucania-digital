# Vitrina Araucanía

Marketplace digital para locales de artesanía inspirados en el Mercado Municipal de Temuco. Permite explorar piezas por rubro, filtrar locatarios históricos de muestra, visualizar piezas seleccionadas en 3D/AR, ejecutar compras multivendedor con control de stock e idempotencia, gestionar un local como artesano y revisar métricas de conversión y segmentación RFM.

> **Estado de demo y despliegue:** el proyecto funciona de inmediato en modo demo local (`npm run dev`, sin variables externas) con 12 locales ficticios (`is_demo = true`), 60 piezas ilustradas y pagos simulados. El esquema Supabase, la restauración de demo ([`scripts/reset-demo.sql`](scripts/reset-demo.sql)) y la configuración de despliegue en Vercel quedan listos; el repositorio se mantiene privado hasta completar el despliegue en la nube (T029) y la autorización escrita del cliente/curso (D3).

![Portada de Vitrina Araucanía en escritorio](docs/capturas/home.png)

## Qué problema resuelve

Tras el incendio de 2016 del Mercado Municipal de Temuco, muchos talleres y locatarios perdieron un punto central de exhibición. Este prototipo reúne catálogo, identidad de puesto histórico, señales de confianza (stock bajo, compradores recientes, precio de referencia) y analítica comercial en una arquitectura **headless** donde Next.js traduce HTTP y las reglas críticas se ejecutan de forma equivalente en memoria (demo) y en PostgreSQL con Row-Level Security (producción).

## Stack tecnológico

- **Frontend y API:** Next.js 16 (App Router, Turbopack), React 19, TypeScript 5.9, Tailwind CSS v4, Lucide Icons, `@google/model-viewer`.
- **Base de datos y seguridad:** PostgreSQL / Supabase (`@supabase/ssr`, `@supabase/supabase-js`), Auth, Storage (`product-media` limitado a 3 MiB), RLS en esquema `private` y RPCs `SECURITY DEFINER`.
- **Pruebas y calidad:** Vitest 3.2, `@electric-sql/pglite` (PostgreSQL embebido en WebAssembly para pruebas reales de paridad SQL y RLS), Playwright 1.58 (E2E en Chromium), ESLint 9, Prettier 3 y GitHub Actions CI.

## Arquitectura headless

```text
Next.js App Router + React 19           Futuro cliente móvil / externo
              +------------------ HTTPS /api/* ------------------+
                                       |
                      app/api/[[...path]]/route.ts
                (validación lib/validacion.ts + contrato lib/contrato.ts)
                                       |
                           Interfaz Store (lib/store/types.ts)
                       +---------------+----------------+
                       |                                |
            lib/store/supabase.ts              lib/store/memory.ts
         (Auth · Postgres RPC · RLS)          (Demo JSON + memoria)
```

- **Contrato tipado único:** [`lib/contrato.ts`](lib/contrato.ts) define todas las rutas y formas de entrada/salida. La API las verifica con `satisfies` y las pantallas consumen el mismo mapa tipado desde [`lib/client.ts`](lib/client.ts).
- **Dos adaptadores intercambiables:** [`lib/store/types.ts`](lib/store/types.ts) abstrae las operaciones de la tienda. La API nunca pregunta si corre en modo demo o contra Supabase.
- **Vistas y reglas puras:** [`lib/catalogo.ts`](lib/catalogo.ts) resuelve búsqueda insensible a tildes y filtros; [`lib/comercio.ts`](lib/comercio.ts) centraliza despacho gratis sobre $45.000 CLP por local, comisión del 10 %, límites de carrito (30 líneas / 20 unidades) y transiciones de estado.

## Tres decisiones de arquitectura en profundidad

### 1. Checkout atómico con bloqueo de stock (`FOR UPDATE`)

**Problema:** dos compradores que adquieren la última unidad simultáneamente provocarían sobreventa si el stock se verificara solo en memoria de aplicación; además, bloquear filas en distinto orden entre compras concurrentes puede producir deadlocks.

**Solución:** [`checkout_orders`](supabase/migrations/202612140001_hardening_and_indexes.sql) ordena los ítems por `product_id` antes de ejecutar `SELECT ... FOR UPDATE` sobre `public.products`, verifica que el producto esté activo, tenga stock suficiente y conserve el `expected_price` visto en el carrito, y recién entonces descuenta stock y crea un pedido por cada local (`order by p.seller_id`). Ante cualquier discrepancia de precio o stock lanza `SQLSTATE P0001` (mapeado a HTTP `409` en [`lib/store/supabase.ts`](lib/store/supabase.ts)) y revierte la transacción completa de forma atómica.

- Código de referencia: [`checkout_orders`](supabase/migrations/202612140001_hardening_and_indexes.sql), reglas compartidas en [`lib/comercio.ts`](lib/comercio.ts) y pruebas de rollback atómico en [`tests/unit/rls-sql.test.ts`](tests/unit/rls-sql.test.ts).

### 2. Idempotencia de extremo a extremo

**Problema:** un corte de red o doble clic durante el pago puede reenviar `POST /api/checkout`, duplicando pedidos y descuentos de inventario.

**Solución:** en el cliente, [`checkoutRequest`](lib/carrito.ts) genera un `request_id` UUID y lo reutiliza mientras no cambien los ítems, la modalidad de entrega ni la dirección ([`app/checkout/page.tsx`](app/checkout/page.tsx)). En PostgreSQL, [`checkout_orders`](supabase/migrations/202612140001_hardening_and_indexes.sql) toma un bloqueo transaccional `pg_advisory_xact_lock` sobre `(actor, p_request)`, respaldado por la restricción `unique(user_id, request_id, seller_id)` en `public.orders`. Si el `request_id` ya existe, devuelve exactamente los mismos UUIDs ordenados por `id` sin volver a descontar stock ni duplicar ventas. En modo demo, [`lib/store/memory.ts`](lib/store/memory.ts) replica este comportamiento en `state.requests`.

- Código de referencia: [`checkoutRequest`](lib/carrito.ts), [`checkout_orders`](supabase/migrations/202612140001_hardening_and_indexes.sql) y pruebas E2E en [`tests/vitrina.spec.ts`](tests/vitrina.spec.ts).

### 3. Paridad SQL ↔ TypeScript del recomendador, RLS verificada en PGlite y analítica en SQL

**Problema:** en un prototipo con modo demo en memoria y producción en Supabase, es fácil que el algoritmo de recomendación o los KPIs diverjan entre ambos entornos, o que las políticas RLS se asuman correctas sin probarlas con roles reales.

**Solución:**

- **Recomendador híbrido (`50 %` contenido, `30 %` KNN coseno de 8 vecinos sobre ventana de 90 días, `20 %` popularidad):** la versión TypeScript ([`recommend`](lib/algorithms.ts)) y la función SQL [`get_recommendations`](supabase/migrations/202612140001_hardening_and_indexes.sql) se ejecutan en [`tests/unit/paridad-sql.test.ts`](tests/unit/paridad-sql.test.ts) sobre las migraciones reales y el seed en **PGlite**, comprobando coincidencia exacta de ranking y puntajes hasta `1e-9` (al igual que `coPurchases` ↔ `get_co_purchases`).
- **Seguridad RLS y esquema `private`:** [`202612140001_hardening_and_indexes.sql`](supabase/migrations/202612140001_hardening_and_indexes.sql) mueve los helpers `SECURITY DEFINER` (`private.is_admin()`, `private.current_seller_id()`) al esquema `private` revocado para `PUBLIC` y `anon`, envuelve llamadas `auth.uid()` en `SELECT` (`initPlan`), sanea `catalog_products` omitiendo `sellers.user_id` y divide políticas de escritura por operación. [`tests/unit/rls-sql.test.ts`](tests/unit/rls-sql.test.ts) ejecuta las migraciones en PGlite cambiando el rol real (`set local role anon/authenticated` y `request.jwt.claim.sub`) para verificar aislamiento entre vendedores, entre clientes y acceso administrativo.
- **Analítica y RFM en SQL:** [`get_admin_analytics`](supabase/migrations/202612140001_hardening_and_indexes.sql) calcula KPIs de 30 días, serie diaria de 14 días en `America/Santiago` (inmune a cambios de hora DST de 23h/25h) y agregados RFM de 90 días agrupando compras multivendedor por `request_id`, alimentando un K-Means determinista en [`rfmFromCustomers`](lib/algorithms.ts).

## Instalación y ejecución local

Requiere Node.js `>=22` y npm.

### Modo demo (sin base de datos externa)

```bash
npm ci
npm run dev
```

Abre [http://localhost:3000](http://localhost:3000). En PowerShell, si la política de ejecución bloquea `npm.ps1`, usa `npm.cmd ci` y `npm.cmd run dev`.

### Cuentas de prueba (datos ficticios)

| Rol           | Correo                     | Contraseña         | Uso                                            |
| ------------- | -------------------------- | ------------------ | ---------------------------------------------- |
| Cliente       | `cliente@vitrina.example`  | `AraucaniaDemo26!` | Compras, preferencias, pedidos y valoraciones  |
| Vendedor      | `vendedor@vitrina.example` | `AraucaniaDemo26!` | Gestión de Local 34 (Hebra del Bosque)         |
| Administrador | `admin@vitrina.example`    | `AraucaniaDemo26!` | KPIs de reactivación, conversión, embudo y RFM |

En `/acceso` se muestran botones de acceso rápido cuando el modo demo está activo o cuando `VITRINA_PUBLIC_DEMO=1` está configurado junto a Supabase.

### Supabase local (opcional, requiere Docker)

```bash
npx supabase start
```

Copia el API URL y la clave publishable de `npx supabase status` a `.env.local` siguiendo [`.env.example`](.env.example). Para restaurar los datos de demostración en un proyecto Supabase exclusivo:

```bash
psql "$SUPABASE_DEMO_DB_URL" -v ON_ERROR_STOP=1 -f scripts/reset-demo.sql -f supabase/seed.sql
```

## Pruebas y verificación

```bash
npm run format:check   # Formato Prettier
npm run lint           # ESLint 9 (Next.js core-web-vitals + TypeScript)
npm run typecheck      # tsc --noEmit
npm test               # 83 tests unitarios y de integración SQL en PGlite (9 suites)
npm run build          # Build de producción Next.js
npx playwright install chromium
npm run test:e2e       # 10 recorridos E2E en Playwright (puerto 3100, incluye flujo por teclado a 390 px)
```

Con Supabase local activo se puede ejecutar la suite E2E contra Postgres real definiendo `VITRINA_TEST_SUPABASE=1`. La integración continua en [`.github/workflows/ci.yml`](.github/workflows/ci.yml) corre todas estas etapas en cada PR.

## Recorrido visual

| Portada y catálogo móvil                | Directorio de locales                             | Ficha + vista 3D/RA                  |
| --------------------------------------- | ------------------------------------------------- | ------------------------------------ |
| ![Vista móvil](docs/capturas/movil.png) | ![Locales del mercado](docs/capturas/locales.png) | ![Visor 3D/RA](docs/capturas/ra.png) |

| Asistente de compras                      | Panel de vendedor                             | Panel de administración                          |
| ----------------------------------------- | --------------------------------------------- | ------------------------------------------------ |
| ![Asistente](docs/capturas/asistente.png) | ![Panel vendedor](docs/capturas/vendedor.png) | ![Panel administración](docs/capturas/admin.png) |

También están disponibles las capturas de [local histórico](docs/capturas/local.png), [ficha de producto](docs/capturas/producto.png) y [checkout](docs/capturas/checkout.png).

## Aporte de Boris Baier (`BorBP`)

- **Arquitectura y separación de responsabilidades:** consolidación del contrato tipado ([`lib/contrato.ts`](lib/contrato.ts)), adaptadores intercambiables (`Store`), reglas de negocio centralizadas ([`lib/comercio.ts`](lib/comercio.ts)), vistas puras de catálogo ([`lib/catalogo.ts`](lib/catalogo.ts)) y descomposición del panel de vendedor en componentes especializados ([`components/seller/`](components/seller/)).
- **Endurecimiento PostgreSQL, seguridad y analítica:** diseño y validación de la migración [`202612140001_hardening_and_indexes.sql`](supabase/migrations/202612140001_hardening_and_indexes.sql) (índices, esquema `private`, políticas RLS optimizadas, `get_admin_analytics`, orden determinista en `checkout_orders`, saneamiento de `catalog_products`), validación segura de `Origin` y límite de subida `413` antes de leer `formData`, y script de restauración [`scripts/reset-demo.sql`](scripts/reset-demo.sql).
- **Calidad, accesibilidad y pruebas:** configuración de ESLint, Prettier y CI en GitHub Actions, ampliación de pruebas en PGlite (paridad SQL/TS, RLS real por rol y analítica), dimensiones explícitas en imágenes, cierre con `Escape`, restauración de foco en diálogos y chat, y auditoría móvil Lighthouse documentada en [`docs/lighthouse.md`](docs/lighthouse.md).
- **Recursos y licencias:** curación y atribución de las 141 fotografías WebP, tipografías OFL y modelo 3D en [`public/fotos/CREDITOS.md`](public/fotos/CREDITOS.md) y [`app/creditos/page.tsx`](app/creditos/page.tsx).

## Declaración honesta de uso de IA

- El commit inicial [`02d1c80`](../../commit/02d1c80) fue generado con **Codex (`codex@openai.com`)** como base funcional del marketplace.
- Las iteraciones posteriores —rediseño fotográfico, separación de adaptadores y contrato tipado, reparación UTF-8/licencias, configuración de CI/lint/formato, endurecimiento de PostgreSQL/RLS/analítica, pruebas PGlite, modularización del panel de vendedor, mejoras de accesibilidad y este caso de estudio— se realizaron con asistencia de **Codex** y **Claude**, revisando cada diff manualmente y validando comportamiento con Vitest, PGlite, Playwright y GitHub Actions.

## Límites conocidos

- **Pagos simulados:** el checkout permite aprobar o rechazar pagos de prueba sin conexión a Webpay ni Mercado Pago reales; `Stablecoin` figura solo como opción conceptual pendiente de evaluación regulatoria.
- **Asistente sin claves por defecto:** el chat de compras y el generador de descripciones operan localmente sobre catálogo y plantillas si el operador no configura `OPENAI_API_KEY` o `ANTHROPIC_API_KEY`.
- **Datos ficticios:** los 12 locales (`is_demo = true`), números de puesto, relatos, compras y cuentas de muestra son ficticios y no corresponden a locatarios reales.
- **Despliegue y visibilidad:** la publicación en Vercel con un proyecto Supabase exclusivo (T029) y el cambio de visibilidad del repositorio quedan pendientes de la autorización escrita del curso/cliente (D3). La estructura técnica del proyecto se detalla además en [`GLOSSARY.md`](GLOSSARY.md).

## Licencia

El código fuente de este repositorio se distribuye bajo licencia [MIT](LICENSE). Las fotografías en `public/fotos/` ([`public/fotos/CREDITOS.md`](public/fotos/CREDITOS.md)), las tipografías en [`public/fonts/`](public/fonts/) (SIL OFL 1.1) y el modelo 3D [`public/modelos/jarron-volcan.glb`](public/modelos/jarron-volcan.glb) conservan sus respectivas licencias indicadas en el detalle de créditos.
