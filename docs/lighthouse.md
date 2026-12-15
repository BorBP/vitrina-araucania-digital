# Auditoría móvil de rendimiento y accesibilidad (T031)

Medición real ejecutada sobre el servidor de producción (`npm run build && npm run start -- --port 3102`) con modo demo local activo, emulación móvil (`390×844`, `deviceScaleFactor=3`) y verificación de flujo de compra completo con teclado.

## Entorno y comandos

- **Fecha:** 2026-12-15 (`UTC`)
- **Navegador:** `Chrome for Testing 159.0.8154.6` (`HeadlessChrome/159.0.0.0`, binario de Playwright)
- **Lighthouse:** `13.8.0`

```bash
npm run build
CHROME_PATH="$(node -e "console.log(require('playwright').chromium.executablePath())")"
npm run start -- --port 3102 &

npx --yes lighthouse http://127.0.0.1:3102/ \
  --no-enable-error-reporting \
  --form-factor=mobile \
  --screenEmulation.mobile \
  --screenEmulation.width=390 \
  --screenEmulation.height=844 \
  --screenEmulation.deviceScaleFactor=3 \
  --only-categories=performance,accessibility,best-practices,seo
```

_(Mismos parámetros ejecutados para `/catalogo` y `/producto/jarron-volcan`.)_

## Resultados comparativos (antes → después)

### Línea base (`main` `8602ec7`)

| Ruta                      | Performance | Accessibility | Best Practices | SEO |   FCP |   LCP |   TBT |   CLS |
| ------------------------- | ----------: | ------------: | -------------: | --: | ----: | ----: | ----: | ----: |
| `/`                       |          96 |            93 |             96 | 100 | 0.8 s | 2.7 s | 20 ms | 0.035 |
| `/catalogo`               |          92 |            92 |             96 | 100 | 0.8 s | 2.9 s | 20 ms | 0.117 |
| `/producto/jarron-volcan` |          90 |            92 |             96 | 100 | 0.8 s | 2.9 s | 20 ms | 0.128 |

**Hallazgos detectados en la línea base:**

1. **Contraste insuficiente (`color-contrast`):** `.demo-bar span` en `app/globals.css` aplicaba `opacity: 0.85` sobre `--muted` (`#535e55`), bajando el contraste a `4.4:1` sobre `#f5f6f3` (< `4.5:1`).
2. **Área táctil insuficiente (`target-size`):** en tarjetas `.product-card-body`, `a.piece-title` (`17.3 px` de alto) y `a.piece-location` (`19.9 px` de alto) quedaban a `21.2 px` de separación segura (< `24 px` WCAG 2.5.8).
3. **CLS > 0.1 y LCP diferido por carga en cliente:** `/catalogo` y `/producto/jarron-volcan` mostraban `<Loading />` hasta completar `fetch`, desplazando el pie de página (`CLS 0.117` y `0.128`), y la foto principal del producto carecía de `fetchPriority="high"` en el HTML inicial. En `/` la barra `.demo-bar` montaba tras `/api/me`, desplazando `26 px` hacia abajo el bloque principal (`CLS 0.035`).
4. **Error 403 en `/api/events` desde `127.0.0.1`:** `assertSameOrigin` comparaba `Origin` con `new URL(request.url).host` (`localhost:3102` interno de `next start`) en vez de `x-forwarded-host` / `host`, dejando un error 403 en consola (`Best Practices 96`).

### Medición final (después de correcciones)

| Ruta                      | Performance | Accessibility | Best Practices | SEO |   FCP |   LCP |   TBT | CLS |
| ------------------------- | ----------: | ------------: | -------------: | --: | ----: | ----: | ----: | --: |
| `/`                       |          82 |           100 |            100 | 100 | 0.8 s | 5.0 s | 30 ms |   0 |
| `/catalogo`               |         100 |           100 |            100 | 100 | 0.8 s | 0.8 s | 20 ms |   0 |
| `/producto/jarron-volcan` |         100 |           100 |            100 | 100 | 0.8 s | 1.3 s | 30 ms |   0 |

Todas las rutas cumplen los umbrales de la tarea `T031`: **Accessibility ≥ 95** (`100` en las 3 rutas), **Mobile Performance ≥ 80** (`82`, `100`, `100`) y **CLS = 0**.

> **Nota sobre `/`:** al pasar el contenido inicial a hidratación desde el servidor se eliminó el salto de diseño (`CLS: 0.035 → 0`). En red móvil simulada (`1.6 Mbps`), las 15 imágenes WebP bajo el pliegue compiten con la portada (`223 KB`), por lo que el LCP simulado de `/` sube de `2.7 s` a `5.0 s` manteniendo `Performance 82` (`≥ 80`), mientras `/catalogo` y `/producto/jarron-volcan` alcanzan `100/100/100/100`.

### Corrección posterior de la portada

La portada se volvió a medir con los mismos parámetros (3 corridas por versión, resultados estables). La causa principal del LCP era el peso de la foto: en celular se descargaba la versión de 1200 px (`223 KB`). Ahora `<picture>` entrega `portada-mercado-800.webp` (`79 KB`) bajo 600 px de ancho.

| Ruta `/`               | Performance | Accessibility | Best Practices | SEO |   LCP | CLS |
| ---------------------- | ----------: | ------------: | -------------: | --: | ----: | --: |
| Antes (`d49e741`)      |       81-82 |           100 |            100 | 100 | 5.1 s |   0 |
| Con foto móvil liviana |          98 |           100 |            100 | 100 | 2.5 s |   0 |

Se descartó aplicar `content-visibility: auto` a las secciones inferiores: no mejoró el LCP y bajó Accessibility a `96`.

## Cambios aplicados

1. **Contraste y tamaño táctil (`app/globals.css`):** se retiró `opacity: 0.85` de `.demo-bar span` (sube a ~`6.0:1`) y se fijó `min-height: 24px` en `.piece-title` y `.piece-location` conservando truncado con puntos suspensivos.
2. **Hidratación inicial en servidor y eliminación de `<Loading />` en SSR (`lib/server.ts`, `lib/client.ts`, `app/layout.tsx`, `app/page.tsx`, `app/catalogo/page.tsx`, `app/producto/[slug]/page.tsx`, `components/*`):**
   - `serverSession`, `serverHomeData`, `serverCatalogData` y `serverProductData` leen el contexto en modo solo lectura sin mutar cookies durante RSC.
   - `StoreShell` recibe `initialSession`, evitando el desplazamiento de `.demo-bar` al cargar.
   - `/catalogo` recibe `searchParams` directamente desde el Server Component sin `<Suspense fallback={<Loading />}>`.
   - Precarga de `dm-sans.woff2`, `fetchPriority="high"` en la imagen principal de producto y en la primera pieza del catálogo, `loading="lazy"` + `fetchPriority="low"` en tarjetas bajo el pliegue y carga diferida de `.product-hover` al pasar el cursor o enfocar.
3. **Validación de origen (`lib/validacion.ts`):** `assertSameOrigin` compara `Origin` contra `x-forwarded-host` o `host` antes de caer en `new URL(request.url).host`, resolviendo el `403` de `/api/events` en `127.0.0.1` sin relajar el bloqueo cross-origin.
4. **Foco por teclado en checkout (`app/checkout/page.tsx`):** al avanzar o retroceder de paso (`1. Entrega` → `2. Pago de prueba` → `3. Revisa tu pedido`), el foco pasa al encabezado del paso activo (`tabIndex={-1}`) para que `Tab` recorra sus controles en orden sin saltar directo al pie de página.

## Verificación solo con teclado y ancho móvil (390 px)

Cubierto de forma automatizada en [`tests/vitrina.spec.ts`](../tests/vitrina.spec.ts) (`compra completa solo con teclado y sin desborde en 390 px`):

- Comprobación de `document.documentElement.scrollWidth <= 390` en `/`, `/catalogo`, `/producto/jarron-volcan`, `/carrito` y `/checkout`.
- Flujo completo usando únicamente `Tab`, `Enter` y escritura de teclado: agregar `Jarrón Volcán` al carrito, ir a `/carrito`, pasar a `/checkout`, autenticar en `/acceso?next=/checkout`, avanzar por `1. Entrega` → `2. Pago de prueba` → `3. Revisa tu pedido` y confirmar el pedido (`¡Pedido confirmado!`).
