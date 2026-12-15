# Vitrina Araucanía

Marketplace digital para locales de artesanía inspirados en el Mercado Municipal de Temuco. Permite explorar piezas por rubro, filtrar locatarios históricos de muestra, revisar piezas seleccionadas en 3D o realidad aumentada, hacer compras multivendedor con control de stock e idempotencia, administrar un taller y consultar métricas de conversión y segmentación RFM.

**Demo pública:** [vitrina-araucania.vercel.app](https://vitrina-araucania.vercel.app). Corre en modo demo, con datos de muestra en memoria que se reinician con el servidor.

El proyecto arranca de inmediato en modo demo local (`npm run dev`, sin variables externas) con 12 locales ficticios (`is_demo = true`), 60 piezas ilustradas y pagos simulados. El esquema de Supabase, el script de restauración ([`scripts/reset-demo.sql`](scripts/reset-demo.sql)) y la configuración para despliegue ya están preparados.

![Portada de Vitrina Araucanía en escritorio](docs/capturas/home.png)

## Qué problema resuelve

Tras el incendio de 2016 del Mercado Municipal de Temuco, varios talleres y locatarios perdieron un espacio común de exhibición. Este prototipo reúne el catálogo, la reseña de los puestos históricos, señales de compra (stock bajo, compradores recientes de la semana, precio anterior de referencia) y analítica comercial sobre una arquitectura headless: Next.js atiende la interfaz y la API HTTP, mientras las reglas críticas corren de forma equivalente en memoria (demo) y en PostgreSQL con Row-Level Security (producción).

## Stack tecnológico

La aplicación web corre sobre Next.js 16 (App Router), React 19, TypeScript 5.9, Tailwind CSS v4, Lucide Icons y `@google/model-viewer` (cargado bajo demanda al abrir la vista 3D/RA). La persistencia y autenticación usan PostgreSQL / Supabase (`@supabase/ssr`, `@supabase/supabase-js`), Storage limitado a `3 MiB` en el bucket `product-media`, esquema `private` para helpers RLS y funciones RPC `SECURITY DEFINER`.

Para pruebas y control de calidad usa Vitest 3.2, `@electric-sql/pglite` (PostgreSQL embebido en WebAssembly para verificar SQL y RLS reales sin Docker), Playwright 1.58 en Chromium, ESLint 9, Prettier 3 y GitHub Actions.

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

[`lib/contrato.ts`](lib/contrato.ts) define todas las rutas y sus esquemas de entrada y salida; la API las valida con `satisfies` y el cliente las consume desde [`lib/client.ts`](lib/client.ts). Detrás de esa capa, [`lib/store/types.ts`](lib/store/types.ts) abstrae la tienda en dos adaptadores intercambiables para que ningún endpoint pregunte si corre en memoria o contra Supabase. Las reglas puras viven separadas: búsqueda insensible a tildes y filtros en [`lib/catalogo.ts`](lib/catalogo.ts), y despacho gratis sobre $45.000 CLP por local, comisión del 10 %, topes del carrito (30 líneas y 20 unidades por pieza) y transiciones de pedido en [`lib/comercio.ts`](lib/comercio.ts).

## Decisiones de arquitectura

El detalle completo y las alternativas descartadas están documentados en [ADR-001](docs/adr/001-checkout-y-recomendador.md). En resumen, el diseño resuelve tres puntos críticos:

1. **Checkout atómico con bloqueo ordenado (`FOR UPDATE`):** [`checkout_orders`](supabase/migrations/202612140001_hardening_and_indexes.sql) ordena los ítems por `product_id` antes de tomar `SELECT ... FOR UPDATE` sobre `public.products`. Esto evita deadlocks y sobreventa cuando dos compradores toman la última unidad a la vez. Si cambia el stock o el `expected_price`, la transacción revierte con `SQLSTATE P0001` (HTTP `409` en [`lib/store/supabase.ts`](lib/store/supabase.ts)); si todo coincide, descuenta stock y crea un pedido por cada local.
2. **Idempotencia de extremo a extremo:** [`checkoutRequest`](lib/carrito.ts) conserva el mismo `request_id` UUID mientras no cambien los productos, el despacho ni la dirección en [`app/checkout/page.tsx`](app/checkout/page.tsx). En la base, `checkout_orders` toma `pg_advisory_xact_lock` sobre `(actor, p_request)` respaldado por `unique(user_id, request_id, seller_id)`, devolviendo exactamente los mismos pedidos si un corte de red repite la solicitud. [`lib/store/memory.ts`](lib/store/memory.ts) reproduce el comportamiento con `state.requests`.
3. **Paridad SQL ↔ TypeScript y RLS verificada en PGlite:** el recomendador híbrido (`50 %` similitud de contenido, `30 %` KNN coseno de `8` vecinos en ventana de `90` días y `20 %` popularidad) y las co-compras corren tanto en [`lib/algorithms.ts`](lib/algorithms.ts) como en `get_recommendations` y `get_co_purchases`, y [`tests/unit/paridad-sql.test.ts`](tests/unit/paridad-sql.test.ts) comprueba coincidencia hasta `1e-9` ejecutando las migraciones reales sobre PGlite. A su vez, [`tests/unit/rls-sql.test.ts`](tests/unit/rls-sql.test.ts) cambia el rol real de sesión (`anon`, cliente A/B, vendedor A/B y administrador) para verificar aislamiento entre locales y clientes, acceso al esquema `private` y la analítica `get_admin_analytics` con serie diaria en `America/Santiago` y K-Means RFM.

## Rendimiento y accesibilidad móvil

La auditoría documentada en [`docs/lighthouse.md`](docs/lighthouse.md) midió el servidor de producción en emulación móvil (`390×844`): tras mover la hidratación inicial al servidor, definir dimensiones explícitas en imágenes, entregar `portada-mercado-800.webp` (`79 KB`) bajo `600 px` de ancho y corregir el foco por teclado en el checkout, las tres rutas auditadas alcanzaron `Accessibility 100`, `Best Practices 100`, `SEO 100` y `CLS 0`, con `Performance 98` en `/` (LCP `2.5 s`) y `Performance 100` en `/catalogo` y `/producto/jarron-volcan`. El diálogo 3D/RA y el panel del asistente se cargan de forma diferida al solicitarlos.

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

En `/acceso` aparecen botones de acceso rápido cuando el modo demo está activo o cuando `VITRINA_PUBLIC_DEMO=1` acompaña a Supabase.

### Supabase local (opcional, requiere Docker)

```bash
npx supabase start
```

Copia el API URL y la clave publishable de `npx supabase status` a `.env.local` siguiendo [`.env.example`](.env.example). Para restaurar los datos de muestra en un proyecto Supabase exclusivo:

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

Con Supabase local activo se puede correr la suite E2E contra PostgreSQL real definiendo `VITRINA_TEST_SUPABASE=1`. El flujo en [`.github/workflows/ci.yml`](.github/workflows/ci.yml) ejecuta todas estas verificaciones en cada pull request.

## Recorrido visual

| Portada y catálogo móvil                | Directorio de locales                             | Ficha y vista 3D/RA                  |
| --------------------------------------- | ------------------------------------------------- | ------------------------------------ |
| ![Vista móvil](docs/capturas/movil.png) | ![Locales del mercado](docs/capturas/locales.png) | ![Visor 3D/RA](docs/capturas/ra.png) |

| Asistente de compras                      | Panel de vendedor                             | Panel de administración                          |
| ----------------------------------------- | --------------------------------------------- | ------------------------------------------------ |
| ![Asistente](docs/capturas/asistente.png) | ![Panel vendedor](docs/capturas/vendedor.png) | ![Panel administración](docs/capturas/admin.png) |

También están disponibles las capturas de [local histórico](docs/capturas/local.png), [ficha de producto](docs/capturas/producto.png) y [checkout](docs/capturas/checkout.png).

## Aporte de Boris Baier (`BorBP`)

Consolidé el contrato tipado ([`lib/contrato.ts`](lib/contrato.ts)), los adaptadores intercambiables (`Store`), las reglas comerciales centralizadas ([`lib/comercio.ts`](lib/comercio.ts)), las vistas puras de catálogo ([`lib/catalogo.ts`](lib/catalogo.ts)) y la separación del panel de vendedor en [`components/seller/`](components/seller/).

En la base de datos diseñé y probé la migración [`202612140001_hardening_and_indexes.sql`](supabase/migrations/202612140001_hardening_and_indexes.sql) (índices, esquema `private`, políticas RLS con `initPlan`, `get_admin_analytics`, bloqueo ordenado en `checkout_orders` y saneamiento de `catalog_products`), la validación de `Origin`, el rechazo `413` previo a leer `formData` y el script [`scripts/reset-demo.sql`](scripts/reset-demo.sql).

En calidad y frontend configuré ESLint, Prettier y CI en GitHub Actions, amplié las pruebas SQL/RLS en PGlite, separé componentes pesados bajo demanda, corregí dimensiones de imágenes, manejo de foco y teclado, áreas táctiles y comportamiento móvil, y registré la auditoría en [`docs/lighthouse.md`](docs/lighthouse.md), [`docs/adr/001-checkout-y-recomendador.md`](docs/adr/001-checkout-y-recomendador.md), [`public/fotos/CREDITOS.md`](public/fotos/CREDITOS.md) y [`app/creditos/page.tsx`](app/creditos/page.tsx).

## Declaración de uso de IA

El commit inicial [`02d1c80`](../../commit/02d1c80) fue generado con Codex (`codex@openai.com`) como base funcional del marketplace. Las iteraciones posteriores (rediseño fotográfico, separación de adaptadores y contrato tipado, reparación UTF-8 y licencias, CI/lint/formato, endurecimiento PostgreSQL/RLS/analítica, pruebas PGlite, modularización del panel de vendedor, accesibilidad, rendimiento móvil y documentación) contaron con asistencia de Codex y Claude, revisando cada cambio manualmente y verificando su comportamiento con Vitest, PGlite, Playwright y GitHub Actions.

## Límites conocidos

- El checkout aprueba o rechaza pagos simulados sin conexión real con Webpay ni Mercado Pago; `Stablecoin` figura solo como propuesta conceptual sujeta a evaluación regulatoria.
- El chat de compras y el borrador de descripciones operan localmente sobre catálogo y plantillas mientras el operador no defina `OPENAI_API_KEY` o `ANTHROPIC_API_KEY`.
- Los 12 locales (`is_demo = true`), números de puesto, relatos, compras y cuentas de prueba son ficticios y no representan locatarios reales.
- La demo pública en Vercel usa el adaptador en memoria: las cuentas, compras y cambios no persisten. El despliegue con un proyecto Supabase exclusivo sigue pendiente. La estructura de archivos se resume en [`GLOSSARY.md`](GLOSSARY.md).

## Licencia

El código fuente de este repositorio se distribuye bajo licencia [MIT](LICENSE). Las fotografías en `public/fotos/` ([`public/fotos/CREDITOS.md`](public/fotos/CREDITOS.md)), las tipografías en [`public/fonts/`](public/fonts/) (SIL OFL 1.1) y el modelo 3D [`public/modelos/jarron-volcan.glb`](public/modelos/jarron-volcan.glb) conservan sus respectivas licencias indicadas en el detalle de créditos.
