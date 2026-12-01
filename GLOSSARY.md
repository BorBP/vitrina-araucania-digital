# Glosario

**Local**: tienda de un artesano en la vitrina. Lleva número de local y, si fue locatario del Mercado Municipal de Temuco antes del incendio de 2016, el sello de locatario histórico.

**Tienda** (`Store`, `lib/store/types.ts`): todo lo que la API puede leer o cambiar, como el catálogo, el checkout, los pedidos, las piezas o los eventos. Tiene dos adaptadores intercambiables y la API nunca pregunta cuál está activo.

**Adaptador Supabase** (`lib/store/supabase.ts`): la Tienda en producción. Las reglas que protegen datos corren en SQL, con RLS.

**Adaptador en memoria** (`lib/store/memory.ts`): la Tienda en modo demo y en pruebas. Usa los datos de `data/demo.json`.

**Reglas de comercio** (`lib/comercio.ts`): despacho, comisión del 10%, un pedido por local, estados del pedido y quién puede valorar. Es la única fuente en TypeScript. El SQL repite los números y `tests/unit/comercio.test.ts` verifica que coincidan.

**Recomendador** (`lib/algorithms.ts`, `RECOMMENDER`): ranking híbrido de 0,5 contenido, 0,3 KNN y 0,2 popularidad, con arranque en frío por intereses. En producción corre en SQL (`get_recommendations`). `tests/unit/paridad-sql.test.ts` ejecuta ese SQL en PGlite y lo compara con el TypeScript.
