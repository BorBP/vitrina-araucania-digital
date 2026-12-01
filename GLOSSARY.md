# Glosario

**Local**: tienda de un artesano en la vitrina. Lleva número de local y, si fue locatario del Mercado Municipal de Temuco antes del incendio de 2016, el sello de locatario histórico.

**Tienda** (`Store`, `lib/store/types.ts`): todo lo que la API puede leer o cambiar, como el catálogo, el checkout, los pedidos, las piezas o los eventos. Tiene dos adaptadores intercambiables y la API nunca pregunta cuál está activo.

**Adaptador Supabase** (`lib/store/supabase.ts`): la Tienda en producción. Las reglas que protegen datos corren en SQL, con RLS.

**Adaptador en memoria** (`lib/store/memory.ts`): la Tienda en modo demo y en pruebas. Usa los datos de `data/demo.json`.

**Reglas de comercio** (`lib/comercio.ts`): despacho, comisión del 10%, un pedido por local, estados del pedido y quién puede valorar. Es la única fuente en TypeScript. El SQL repite los números y `tests/unit/comercio.test.ts` verifica que coincidan.

**Recomendador** (`lib/algorithms.ts`, `RECOMMENDER`): ranking híbrido de 0,5 contenido, 0,3 KNN y 0,2 popularidad, con arranque en frío por intereses. En producción corre en SQL (`get_recommendations`). `tests/unit/paridad-sql.test.ts` ejecuta ese SQL en PGlite y lo compara con el TypeScript.

**Contrato** (`lib/contrato.ts`): la forma de cada respuesta y cada cuerpo de la API, escrita una sola vez. La API la cumple con `satisfies` y las pantallas llaman `api(rutas.ficha(slug))`, así que si se renombra un campo el error aparece al compilar.

**Vistas del catálogo** (`lib/catalogo.ts`): la búsqueda (ignora tildes, exige todas las palabras, 9 filtros y 3 órdenes), el inicio, los locales y la ficha de producto. Son funciones puras: la API lee los parámetros y les entrega el catálogo.

**Validación** (`lib/validacion.ts`): convierte el cuerpo de cada petición en datos tipados o responde con el error que ve el usuario.

**Carrito** (`lib/carrito.ts`): agregar, cambiar cantidades, actualizar precios y stock, y el token anti doble cobro (`checkoutRequest`), que reutiliza el mismo `request_id` si se reintenta la misma compra. Los límites de 30 piezas distintas y 20 unidades por pieza están en `CART_LIMITS`, dentro de las reglas de comercio.
