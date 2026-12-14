# Vitrina Araucanía

Mockup funcional de un marketplace para los locales de artesanía del Mercado Municipal de Temuco. La vitrina reúne platería mapuche, textiles y tejidos a telar, cestería, tallados en madera, cerámica, cuero, instrumentos y recuerdos típicos. Cada local tiene número, rubro, historia y catálogo. Los locatarios históricos de muestra llevan un sello y se pueden filtrar desde el directorio.

El seed contiene 12 locales ficticios, seis de ellos caracterizados como antiguos locatarios, y 60 piezas ilustradas. Las comunas son reales. Los nombres comerciales, números de local, relatos, ventas y valoraciones se crearon para demostrar el funcionamiento. Ninguna ficha representa a un locatario real.

## Ejecutar el mockup

Requiere Node.js 22 o 24 LTS y npm.

```bash
npm ci
npm run dev
```

Abre [http://localhost:3000](http://localhost:3000). Si PowerShell no encuentra Node o bloquea `npm.ps1`, ejecuta lo siguiente desde la carpeta del repositorio.

```powershell
$env:Path = 'C:\Program Files\nodejs;' + $env:Path
npm.cmd ci
npm.cmd run dev
```

El modo demo funciona sin configurar Supabase. El carrito se guarda en el navegador. Las cuentas nuevas, los intereses, los cambios de productos, los pedidos y los eventos duran mientras se mantenga la instancia del demo. Con Supabase configurado las cuentas se guardan en Auth y las operaciones en Postgres y Storage.

### Cuentas de prueba

| Perfil        | Correo                     | Pantalla                             |
| ------------- | -------------------------- | ------------------------------------ |
| Cliente       | `cliente@vitrina.example`  | Mis pedidos, carrito y checkout      |
| Vendedor      | `vendedor@vitrina.example` | Local 34, Hebra del Bosque           |
| Administrador | `admin@vitrina.example`    | Indicadores de compra y reactivación |

Usa `AraucaniaDemo26!` como contraseña. En `/acceso` hay botones de acceso rápido para las tres cuentas cuando está activo el modo demo. En Supabase las cuentas de prueba están disponibles al cargar el seed.

## Recorridos

| Pantalla             | Qué probar                                                                                                                                                                                                                                                                 |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Inicio               | Usa la búsqueda principal con «Bufanda Bruma». Abre un rubro para ver sus locales.                                                                                                                                                                                         |
| Catálogo             | Filtra por categoría, precio, material, comuna, local o pasillo. Activa «Locatarios del Mercado» para acotar a los locales históricos de muestra.                                                                                                                          |
| Locales              | En `/locales` activa «Locatarios del Mercado» y selecciona «Textiles y lana». Entra a Hebra del Bosque para ver el número de local, el sello, la historia ficticia y su catálogo.                                                                                          |
| Ficha y RA           | Abre `/producto/jarron-volcan`. Revisa stock, valoraciones y el ranking personalizado. Selecciona «Ver en tu espacio» para girar el modelo en el escritorio o colocarlo con la cámara de un celular compatible. Comparte la ficha por WhatsApp, Facebook o X.              |
| Compra               | Agrega Manta Pewén y Jarrón Volcán. El carrito agrupa por local. Entra como cliente y completa los pasos de entrega, pago de prueba y revisión. Prueba los resultados aprobado y rechazado. La aprobación genera un pedido por local, descuenta stock y registra la venta. |
| Vendedor             | Crea una ficha, sube una imagen, ajusta precio y stock, y archiva el producto. Revisa «Pedidos» y «Ventas». El editor puede generar una descripción a partir de lo que escribas.                                                                                           |
| Administración       | Revisa «Locatarios reactivados digitalmente», las métricas de compra y los segmentos RFM. El primer indicador cuenta locales con origen histórico y al menos una venta registrada.                                                                                         |
| Registro e intereses | Crea una cuenta de cliente en `/acceso` para pasar a `/preferencias`. Elige tus rubros para personalizar el inicio.                                                                                                                                                        |
| Recomendaciones      | Revisa «Recomendado para ti», «Similares» y «Quienes compraron esto también…» en la ficha. Abre «¿Por qué te lo recomendamos?» para ver los puntajes de contenido, afinidad colaborativa y popularidad.                                                                    |
| Ayuda de compra      | Abre el chat «Ayuda de compra» y pide «Busco un regalo de lana bajo $20.000».                                                                                                                                                                                              |
| Privacidad           | Abre `/privacidad` desde el pie de página para conocer los datos que usa el marketplace y quién puede acceder a ellos.                                                                                                                                                     |

## Arquitectura headless

```text
Next.js App Router + React + Tailwind     Futuro cliente móvil
                  +------------- HTTPS /api/* -------------+
                                      |
                             Route handlers
                      +---------------+----------------+
                      |                                |
            Supabase con @supabase/ssr            Adaptador demo
           Auth · Postgres RPC · Storage           JSON + memoria
                     RLS
```

La interfaz pide y modifica datos mediante rutas HTTP JSON. Las imágenes se leen como recursos estáticos o desde Storage. La API usa la cookie de Supabase Auth y la clave publicable. Las políticas aplican por comprador, vendedor o administrador. Un cliente móvil podría usar los mismos recursos con un cliente HTTP que gestione la cookie.

| Ruta de API                                                               | Uso                                               |
| ------------------------------------------------------------------------- | ------------------------------------------------- |
| `GET /api/home`, `/api/catalog`, `/api/products/:slug`                    | Portada, búsqueda y ficha                         |
| `GET /api/locales`, `/api/locales/:id`                                    | Rubros, filtro histórico y catálogo de cada local |
| `GET /api/recommendations`, `GET/POST /api/interests`                     | Ranking y preferencias                            |
| `GET /api/me`, `POST /api/auth/:action`                                   | Sesión y acceso                                   |
| `POST /api/checkout`, `GET /api/orders`, `POST /api/reviews`              | Compra de prueba, pedidos y valoraciones          |
| `GET /api/seller`, `POST /api/seller/{products,orders,media,description}` | Gestión de un local                               |
| `GET /api/admin`, `POST /api/events`, `POST /api/assistant`               | Indicadores, navegación y ayuda de compra         |

El local es la entidad publicada en `sellers`. Registra `origen` (`ex_locatario_mercado` o `artesano_regional`), `local_number`, `historical_stall` opcional, `sector` e `is_demo`. En público, cada ficha usa ese número, rubro, catálogo y sello correspondiente. El checkout valida la identidad, el precio y el stock en el servidor, deduplica reintentos y genera un pedido por local. Cobra una comisión simulada del 10 % sobre piezas. El despacho cuesta $3.990 por local bajo $45.000 y es gratuito desde ese monto.

### Funciones de apoyo

- El recomendador pondera contenido (50 %), KNN coseno con hasta ocho vecinos (30 %) y popularidad (20 %). El contenido compara rubro, material y precio con las piezas vistas o compradas. El KNN pondera vistas, carrito y compras con 1, 3 y 5. La popularidad combina unidades vendidas y valoraciones de los últimos 30 días. Cada componente se normaliza entre 0 y 1. El arranque en frío usa los intereses indicados o el ranking popular.
- «Similares» ordena por rubro, material y cercanía de precio. «Quienes compraron esto también…» usa compras de los últimos 90 días y muestra piezas activas en stock que al menos dos compradores tienen en común. La RPC `get_co_purchases` devuelve solo identificadores de productos.
- Las señales de compra usan stock actual, compradores distintos en los últimos siete días, valoraciones y el precio anterior registrado en los últimos 30 días si supera al actual. El carrito calcula cuánto falta para el despacho gratuito por local. Las historias de muestra se identifican como ficticias.
- El panel calcula conversión, abandono, CTR y ticket promedio en una ventana de 30 días. La comisión y la reactivación se acumulan desde el inicio. Los grupos RFM usan k-means sobre compras de los últimos 90 días.
- `<model-viewer>` carga el GLB local de Jarrón Volcán. Selecciona WebXR, Scene Viewer o Quick Look según la compatibilidad del dispositivo. La colocación con cámara requiere un celular compatible y un sitio servido por HTTPS.
- La ayuda de compra y el editor funcionan con búsqueda y plantillas locales. Si el operador configura `OPENAI_API_KEY` o `ANTHROPIC_API_KEY`, el servidor puede usar ese proveedor y volver al respaldo si falla.
- Supabase RLS protege todas las tablas de la aplicación y los objetos de Storage. El vendedor modifica sus productos y pedidos. La dirección se pide solo para despacho. El checkout simulado no solicita tarjeta.
- El checkout ofrece un pago simulado con aprobación o rechazo. Stablecoin aparece como una opción conceptual pendiente de evaluación regulatoria.

### Archivos

| Carpeta                                     | Contenido                                                         |
| ------------------------------------------- | ----------------------------------------------------------------- |
| `app/`, `components/`                       | Escaparate, fichas, checkout, paneles, estilos y API              |
| `lib/`                                      | Adaptadores, recomendaciones, analítica e IA                      |
| `supabase/migrations/`, `supabase/seed.sql` | Esquema, RLS, Auth, Storage, RPC y datos de muestra               |
| `scripts/`, `data/`, `public/`              | Generador SQL/JSON, catálogo local e ilustraciones SVG originales |
| `tests/`, `docs/capturas/`                  | Recorridos de Playwright y capturas                               |

## Verificación local

```bash
npm run build
npx tsc --noEmit
npx playwright install chromium
npm run test:e2e
```

Playwright levanta `npm run dev` en el puerto 3100. Para generar las capturas, ejecuta la suite en modo demo con `VITRINA_CAPTURES=1` y sin variables de Supabase ni de proveedores de IA. El escritorio usa 1366 × 768 y la portada móvil usa 390 × 844.

Para usar Supabase local, activa Docker y ejecuta `npx supabase start`. Copia el API URL y la clave publishable de `npx supabase status` a las variables de `.env.local` indicadas en `.env.example`. Reinicia Next. Para correr la misma suite contra Supabase, define también `VITRINA_TEST_SUPABASE=1`. `npx supabase db reset --local` reconstruye la base local de este proyecto y carga sus fixtures.

### Capturas

- [Portada](docs/capturas/home.png), [portada móvil](docs/capturas/movil.png), [directorio de locales](docs/capturas/locales.png) y [local histórico](docs/capturas/local.png).
- [Ficha de producto](docs/capturas/producto.png), [visor de RA](docs/capturas/ra.png) y [ayuda de compra](docs/capturas/asistente.png).
- [Checkout](docs/capturas/checkout.png), [panel del vendedor](docs/capturas/vendedor.png) y [panel de administración](docs/capturas/admin.png).

## Despliegue pendiente

1. Crea un proyecto Supabase dedicado al mockup. Copia su Project URL, clave publishable e identificador del proyecto.
2. Ejecuta lo siguiente desde este repositorio para aplicar migraciones y cargar las cuentas de muestra.

   ```bash
   npx supabase login
   npx supabase link --project-ref TU_PROJECT_REF
   npx supabase db push --include-seed
   ```

3. Vincula un proyecto Vercel con framework Next.js y Node.js 22.x o 24.x. Configura estas variables para Production.

   ```bash
   npx vercel login
   npx vercel link
   npx vercel env add NEXT_PUBLIC_SUPABASE_URL production
   npx vercel env add NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY production
   ```

4. Ejecuta `npx vercel --prod`. Configura el Site URL HTTPS en Supabase Auth y prueba las cuentas de cada rol al publicarlo.

Para recibir usuarios reales, usa un proyecto independiente con las migraciones y sin el seed de credenciales públicas. Quedan pendientes la operación de una pasarela real y el canal de privacidad a cargo del operador.

## Pruebas

- `npm test`: pruebas unitarias con Vitest, que no necesitan navegador ni conexión. Cubren las reglas de comercio, el contrato de la Tienda con el adaptador en memoria y el recomendador. También ejecutan las migraciones y la semilla en un Postgres embebido (PGlite) para comprobar que el SQL de producción da el mismo ranking que el TypeScript.
- `npm run test:e2e`: recorridos completos con Playwright en modo demo.

La arquitectura y sus términos están explicados en `GLOSSARY.md`.
