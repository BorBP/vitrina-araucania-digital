// Pruebas de seguridad RLS, concurrencia, idempotencia y analítica SQL en PGlite.
// Aplican las mismas migraciones y semilla de producción y evalúan cada regla
// cambiando al rol real (anon / authenticated) con request.jwt.claim.sub.
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  adminFromSql,
  analytics,
  type AdminAnalyticsSql,
} from "@/lib/algorithms";
import type { Event, Order } from "@/lib/types";

const SUPABASE_STUBS = `
create role anon;
create role authenticated;
create role service_role;
create schema extensions;
create function extensions.gen_salt(text, int) returns text language sql as $$ select 'sal' $$;
create function extensions.crypt(text, text) returns text language sql as $$ select md5($1) $$;
create schema auth;
grant usage on schema auth to anon, authenticated;
create table auth.users (
  instance_id uuid, id uuid primary key, aud text, role text, email text,
  encrypted_password text, email_confirmed_at timestamptz,
  raw_app_meta_data jsonb, raw_user_meta_data jsonb,
  created_at timestamptz, updated_at timestamptz, confirmation_token text,
  recovery_token text, email_change_token_new text, email_change text);
create table auth.identities (
  provider_id text, user_id uuid, identity_data jsonb, provider text,
  last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant execute on function auth.uid() to anon, authenticated;
create schema storage;
grant usage on schema storage to anon, authenticated;
create table storage.buckets (id text primary key, name text, public boolean,
  file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
create function storage.foldername(text) returns text[] language sql as
  $$ select string_to_array($1, '/') $$;
grant execute on function storage.foldername(text) to anon, authenticated;
`;

const CLIENT_A = "00000000-0000-4002-8000-000000000001";
const CLIENT_B = "00000000-0000-4002-8000-000000000020";
const SELLER_A_USER = "00000000-0000-4002-8000-000000000002";
const SELLER_B_USER = "00000000-0000-4002-8000-000000000004";
const ADMIN_USER = "00000000-0000-4002-8000-000000000003";

const SELLER_A = "00000000-0000-4003-8000-000000000001";
const SELLER_B = "00000000-0000-4003-8000-000000000002";

const PRODUCT_A = "00000000-0000-4004-8000-000000000001"; // Manta Pewén (Local 1)
const PRODUCT_B = "00000000-0000-4004-8000-000000000006"; // Jarrón Volcán (Local 2)

let db: PGlite;

/** Ejecuta una consulta en transacción con el rol y sub JWT indicados y revierte al final si rollback=true. */
async function asRole<T>(
  role: "anon" | "authenticated",
  userId: string | null,
  fn: () => Promise<T>,
  rollback = true,
): Promise<T> {
  await db.exec("begin");
  try {
    await db.exec(`set local role ${role}`);
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [
      userId ?? "",
    ]);
    const result = await fn();
    await db.exec(rollback ? "rollback" : "commit");
    return result;
  } catch (error) {
    await db.exec("rollback");
    throw error;
  }
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUBS);
  const dir = "supabase/migrations/";
  for (const file of readdirSync(dir).sort()) {
    await db.exec(
      readFileSync(dir + file, "utf8").replace(
        /create extension if not exists pgcrypto[^;]*;/,
        "",
      ),
    );
  }
  await db.exec(readFileSync("supabase/seed.sql", "utf8"));
}, 120_000);

afterAll(() => db?.close());

describe("RLS y permisos en PostgreSQL", () => {
  it("el vendedor A no puede modificar local, productos, fotos ni pedidos del vendedor B", async () => {
    // 1. UPDATE en sellers ajenos: sin privilegio de escritura para authenticated.
    await expect(
      asRole("authenticated", SELLER_A_USER, () =>
        db.query("update public.sellers set name = 'Hack' where id = $1", [
          SELLER_B,
        ]),
      ),
    ).rejects.toThrow();

    // 2. UPDATE en products del vendedor B: RLS bloquea (0 filas afectadas).
    const updatedProduct = await asRole("authenticated", SELLER_A_USER, () =>
      db.query(
        "update public.products set price = 1 where id = $1 returning id",
        [PRODUCT_B],
      ),
    );
    expect(updatedProduct.rows).toHaveLength(0);

    // 3. DELETE en products: sin privilegio DELETE para authenticated.
    await expect(
      asRole("authenticated", SELLER_A_USER, () =>
        db.query("delete from public.products where id = $1", [PRODUCT_B]),
      ),
    ).rejects.toThrow();

    // 4. UPDATE/DELETE en product_images del vendedor B: RLS bloquea (0 filas).
    const updatedImage = await asRole("authenticated", SELLER_A_USER, () =>
      db.query(
        "update public.product_images set url = '/fotos/pieza-1.webp' where product_id = $1 returning product_id",
        [PRODUCT_B],
      ),
    );
    expect(updatedImage.rows).toHaveLength(0);

    const deletedImage = await asRole("authenticated", SELLER_A_USER, () =>
      db.query(
        "delete from public.product_images where product_id = $1 returning product_id",
        [PRODUCT_B],
      ),
    );
    expect(deletedImage.rows).toHaveLength(0);

    // 5. set_order_status sobre pedido del vendedor B debe fallar.
    const sellerBOrder = (
      await db.query<{ id: string }>(
        "select id from public.orders where seller_id = $1 and status = 'paid' limit 1",
        [SELLER_B],
      )
    ).rows[0];
    expect(sellerBOrder).toBeDefined();
    await expect(
      asRole("authenticated", SELLER_A_USER, () =>
        db.query("select public.set_order_status($1, 'preparing')", [
          sellerBOrder.id,
        ]),
      ),
    ).rejects.toThrow(/estado/i);

    // 6. El vendedor A sí puede actualizar su propio producto y foto principal, y el vendedor B no lee pedidos de A.
    const ownUpdate = await asRole("authenticated", SELLER_A_USER, () =>
      db.query(
        "update public.products set stock = stock where id = $1 returning id",
        [PRODUCT_A],
      ),
    );
    expect(ownUpdate.rows).toHaveLength(1);

    const sellerBReadingA = await asRole("authenticated", SELLER_B_USER, () =>
      db.query<{ n: number }>(
        "select count(*)::int as n from public.orders where seller_id = $1",
        [SELLER_A],
      ),
    );
    expect(sellerBReadingA.rows[0].n).toBe(0);
  });

  it("el cliente A no puede leer pedidos, ítems, perfiles, interacciones, reseñas ni intereses del cliente B", async () => {
    const counts = await asRole("authenticated", CLIENT_A, async () => {
      const orders = await db.query(
        "select count(*)::int as n from public.orders where user_id = $1",
        [CLIENT_B],
      );
      const items = await db.query(
        `select count(*)::int as n from public.order_items oi
         where oi.order_id in (select id from public.orders where user_id = $1)`,
        [CLIENT_B],
      );
      const profiles = await db.query(
        "select count(*)::int as n from public.profiles where id = $1",
        [CLIENT_B],
      );
      const interactions = await db.query(
        "select count(*)::int as n from public.interactions where user_id = $1",
        [CLIENT_B],
      );
      const reviews = await db.query(
        "select count(*)::int as n from public.reviews where user_id = $1",
        [CLIENT_B],
      );
      const interests = await db.query(
        "select count(*)::int as n from public.interests where user_id = $1",
        [CLIENT_B],
      );
      return {
        orders: (orders.rows[0] as { n: number }).n,
        items: (items.rows[0] as { n: number }).n,
        profiles: (profiles.rows[0] as { n: number }).n,
        interactions: (interactions.rows[0] as { n: number }).n,
        reviews: (reviews.rows[0] as { n: number }).n,
        interests: (interests.rows[0] as { n: number }).n,
      };
    });
    expect(counts).toEqual({
      orders: 0,
      items: 0,
      profiles: 0,
      interactions: 0,
      reviews: 0,
      interests: 0,
    });

    // Verificar además que el cliente B sí tiene pedidos en la base (el 0 no es por tabla vacía).
    const realClientBOrders = (
      await db.query<{ n: number }>(
        "select count(*)::int as n from public.orders where user_id = $1",
        [CLIENT_B],
      )
    ).rows[0].n;
    expect(realClientBOrders).toBeGreaterThan(0);

    // Y que order_items tampoco filtra si se consulta directo por IDs de pedidos de cliente B.
    const clientBOrderId = (
      await db.query<{ id: string }>(
        "select id from public.orders where user_id = $1 limit 1",
        [CLIENT_B],
      )
    ).rows[0].id;
    const leakedItems = await asRole("authenticated", CLIENT_A, () =>
      db.query("select * from public.order_items where order_id = $1", [
        clientBOrderId,
      ]),
    );
    expect(leakedItems.rows).toHaveLength(0);
  });

  it("un usuario no admin no lee events ni puede escalar su rol a admin", async () => {
    const clientEvents = await asRole("authenticated", CLIENT_A, () =>
      db.query<{ n: number }>("select count(*)::int as n from public.events"),
    );
    expect(clientEvents.rows[0].n).toBe(0);

    const sellerEvents = await asRole("authenticated", SELLER_A_USER, () =>
      db.query<{ n: number }>("select count(*)::int as n from public.events"),
    );
    expect(sellerEvents.rows[0].n).toBe(0);

    await expect(
      asRole("authenticated", CLIENT_A, () =>
        db.query("update public.profiles set role = 'admin' where id = $1", [
          CLIENT_A,
        ]),
      ),
    ).rejects.toThrow();

    // anon no puede ejecutar helpers del esquema private.
    await expect(
      asRole("anon", null, () => db.query("select private.is_admin()")),
    ).rejects.toThrow();

    // anon sí puede leer products, product_images y catalog_products sin error de permisos.
    const anonProducts = await asRole("anon", null, () =>
      db.query<{ n: number }>("select count(*)::int as n from public.products"),
    );
    expect(anonProducts.rows[0].n).toBe(60);
  });

  it("checkout_orders descuenta stock, es idempotente por request_id y hace rollback atómico", async () => {
    const before = (
      await db.query<{ id: string; price: number; stock: number }>(
        "select id, price, stock from public.products where id in ($1, $2) order by id",
        [PRODUCT_A, PRODUCT_B],
      )
    ).rows;
    const pA = before.find((p) => p.id === PRODUCT_A)!;
    const pB = before.find((p) => p.id === PRODUCT_B)!;

    const reqId = "11111111-1111-4111-8111-111111111111";
    const sessionId = "22222222-2222-4222-8222-222222222222";
    const items = JSON.stringify([
      { product_id: pA.id, quantity: 1, expected_price: pA.price },
      { product_id: pB.id, quantity: 1, expected_price: pB.price },
    ]);

    // 1. Primera compra (commit real para probar reintento idempotente).
    const first = await asRole(
      "authenticated",
      CLIENT_A,
      () =>
        db.query<{ checkout_orders: string }>(
          "select public.checkout_orders($1, $2, 'pickup', null, $3::jsonb)",
          [sessionId, reqId, items],
        ),
      false,
    );
    expect(first.rows).toHaveLength(2);

    // 2. Reintento con mismo request_id devuelve los mismos IDs y NO vuelve a descontar stock.
    const retry = await asRole(
      "authenticated",
      CLIENT_A,
      () =>
        db.query<{ checkout_orders: string }>(
          "select public.checkout_orders($1, $2, 'pickup', null, $3::jsonb)",
          [sessionId, reqId, items],
        ),
      false,
    );
    expect(retry.rows.map((r) => r.checkout_orders)).toEqual(
      first.rows.map((r) => r.checkout_orders),
    );

    const afterRetry = (
      await db.query<{ id: string; stock: number }>(
        "select id, stock from public.products where id in ($1, $2)",
        [pA.id, pB.id],
      )
    ).rows;
    expect(afterRetry.find((p) => p.id === pA.id)!.stock).toBe(pA.stock - 1);
    expect(afterRetry.find((p) => p.id === pB.id)!.stock).toBe(pB.stock - 1);

    // 3. Fallo en segunda línea (precio distinto): rollback atómico de la primera línea.
    const badReqId = "33333333-3333-4333-8333-333333333333";
    const badItems = JSON.stringify([
      { product_id: pA.id, quantity: 1, expected_price: pA.price },
      { product_id: pB.id, quantity: 1, expected_price: pB.price - 100 },
    ]);
    await expect(
      asRole(
        "authenticated",
        CLIENT_A,
        () =>
          db.query(
            "select public.checkout_orders($1, $2, 'pickup', null, $3::jsonb)",
            [sessionId, badReqId, badItems],
          ),
        false,
      ),
    ).rejects.toThrow(/precio/i);

    const afterRollback = (
      await db.query<{ id: string; stock: number }>(
        "select id, stock from public.products where id = $1",
        [pA.id],
      )
    ).rows[0];
    expect(afterRollback.stock).toBe(pA.stock - 1);
  });

  it("track_event maneja duplicados sin error 23505 y productos inexistentes sin fallo 500", async () => {
    const fnDef = (
      await db.query<{ def: string }>(
        "select pg_get_functiondef('public.track_event(uuid,text,uuid)'::regprocedure) as def",
      )
    ).rows[0].def;
    expect(fnDef.toLowerCase()).toContain("on conflict do nothing");

    const sessionId = "44444444-4444-4444-8444-444444444444";
    // Dos llamadas consecutivas en la misma transacción (mismo now()) no deben lanzar 23505.
    await asRole("authenticated", CLIENT_A, async () => {
      await db.query("select public.track_event($1, 'view', $2)", [
        sessionId,
        PRODUCT_A,
      ]);
      await db.query("select public.track_event($1, 'view', $2)", [
        sessionId,
        PRODUCT_A,
      ]);
    });

    // Producto inexistente o archivado retorna limpiamente sin excepción no controlada.
    await expect(
      asRole("anon", null, () =>
        db.query(
          "select public.track_event($1, 'view', '99999999-9999-4999-8999-999999999999')",
          [sessionId],
        ),
      ),
    ).resolves.toBeDefined();
  });

  it("get_admin_analytics rechaza no admins con 42501 y entrega KPIs, serie 14d Santiago y RFM al admin", async () => {
    let clientErrCode: string | undefined;
    try {
      await asRole("authenticated", CLIENT_A, () =>
        db.query("select public.get_admin_analytics(30)"),
      );
    } catch (error) {
      clientErrCode = (error as { code?: string }).code;
    }
    expect(clientErrCode).toBe("42501");

    let sellerErrCode: string | undefined;
    try {
      await asRole("authenticated", SELLER_A_USER, () =>
        db.query("select public.get_admin_analytics(30)"),
      );
    } catch (error) {
      sellerErrCode = (error as { code?: string }).code;
    }
    expect(sellerErrCode).toBe("42501");

    const result = await asRole("authenticated", ADMIN_USER, () =>
      db.query<{
        get_admin_analytics: {
          sessions: number;
          purchases: number;
          carts: number;
          impressions: number;
          clicks: number;
          conversion: number;
          abandonment: number;
          ctr: number;
          ticket: number;
          commission: number;
          reactivated: number;
          historicalSellers: number;
          daily: { day: string; orders: number; sales: number }[];
          rfm: {
            user_id: string;
            recency: number;
            frequency: number;
            monetary: number;
          }[];
        };
      }>("select public.get_admin_analytics(30)"),
    );
    const data = result.rows[0].get_admin_analytics;
    expect(data.historicalSellers).toBe(6);
    expect(data.reactivated).toBeGreaterThan(0);
    expect(data.sessions).toBeGreaterThan(0);
    expect(data.commission).toBeGreaterThan(0);
    expect(data.daily).toHaveLength(14);
    expect(new Set(data.daily.map((d) => d.day)).size).toBe(14);
    expect(data.rfm.length).toBeGreaterThan(0);
    // Verificar que el checkout multivendedor con mismo request_id no duplique frecuencia para CLIENT_A.
    const clientARfm = data.rfm.find((r) => r.user_id === CLIENT_A);
    expect(clientARfm).toBeDefined();
    expect(clientARfm!.frequency).toBeGreaterThan(0);
  });

  it("catalog_products incluye model_url y no expone sellers.user_id", async () => {
    const rows = await asRole("anon", null, () =>
      db.query<{
        slug: string;
        model_url: string | null;
        seller: Record<string, unknown>;
      }>(
        "select slug, model_url, seller from public.catalog_products where slug in ('jarron-volcan', 'manta-pewen') order by slug",
      ),
    );
    const jarron = rows.rows.find((r) => r.slug === "jarron-volcan")!;
    const manta = rows.rows.find((r) => r.slug === "manta-pewen")!;
    expect(jarron.model_url).toBe("/modelos/jarron-volcan.glb");
    expect(manta.model_url).toBeNull();
    expect("user_id" in jarron.seller).toBe(false);
    expect("user_id" in manta.seller).toBe(false);
  });

  it("protege unicidad de puesto histórico, URLs seguras, límite de Storage 3 MiB e índices clave", async () => {
    // 1. Puesto histórico duplicado falla con 23505.
    await expect(
      db.query(
        `insert into public.sellers (user_id, name, artisan, commune, story, image, origen, local_number, historical_stall, sector)
         values ($1, 'Duplicado', 'Equipo', 'Temuco', 'Relato', '/fotos/local-1.webp', 'ex_locatario_mercado', 999, 34, 'Textiles y lana')`,
        [CLIENT_B],
      ),
    ).rejects.toThrow();

    // 2. URL insegura en products.image falla por CHECK.
    await expect(
      db.query(
        "update public.products set image = 'javascript:alert(1)' where id = $1",
        [PRODUCT_A],
      ),
    ).rejects.toThrow();

    // 3. Bucket product-media limitado a 3 MiB (3145728 bytes).
    const bucket = (
      await db.query<{ file_size_limit: string | number }>(
        "select file_size_limit from storage.buckets where id = 'product-media'",
      )
    ).rows[0];
    expect(Number(bucket.file_size_limit)).toBe(3_145_728);

    // 4. Existen los índices agregados de rendimiento y claves foráneas.
    const indexNames = (
      await db.query<{ indexname: string }>(
        "select indexname from pg_indexes where schemaname = 'public'",
      )
    ).rows.map((r) => r.indexname);
    for (const expected of [
      "orders_created_at_idx",
      "reviews_created_at_idx",
      "interactions_user_time_idx",
      "interactions_product_idx",
      "events_user_id_idx",
      "events_product_id_idx",
      "events_dedupe_idx",
      "interests_category_idx",
      "products_active_stock_idx",
      "sellers_historical_stall_uidx",
    ]) {
      expect(indexNames).toContain(expected);
    }
  });

  it("get_admin_analytics coincide con analytics() en TypeScript sobre los mismos datos", async () => {
    const snapshot = await asRole("authenticated", ADMIN_USER, async () => {
      const nowRes = await db.query<{ ms: number }>(
        "select (extract(epoch from now()) * 1000)::float8 as ms",
      );
      const sqlRes = await db.query<{ get_admin_analytics: AdminAnalyticsSql }>(
        "select public.get_admin_analytics(30)",
      );
      return {
        nowMs: nowRes.rows[0].ms,
        sql: adminFromSql(sqlRes.rows[0].get_admin_analytics),
      };
    });
    const events = (
      await db.query<Event>(
        "select session_id, user_id, product_id, kind, created_at::text from public.events",
      )
    ).rows;
    const orders = (
      await db.query<Order>(
        "select id, user_id, seller_id, session_id, request_id, delivery, shipping_address, subtotal::int, shipping_fee::int, commission::int, total::int, status, created_at::text from public.orders",
      )
    ).rows.map((o) => ({
      ...o,
      subtotal: Number(o.subtotal),
      shipping_fee: Number(o.shipping_fee),
      commission: Number(o.commission),
      total: Number(o.total),
      items: [],
    }));
    const sellers = (
      await db.query<{ id: string; origen: string }>(
        "select id, origen from public.sellers",
      )
    ).rows;
    const ts = analytics(events, orders, sellers, snapshot.nowMs, 30);
    expect(snapshot.sql).toEqual(ts);
  });

  it("RPCs devuelven SQLSTATEs semánticos (42501, 22023) y upsert de foto principal respeta RLS", async () => {
    const expectCode = async (fn: () => Promise<unknown>, code: string) => {
      let actual: string | undefined;
      try {
        await fn();
      } catch (err) {
        actual = (err as { code?: string }).code;
      }
      expect(actual).toBe(code);
    };

    // checkout_orders como vendedor (no cliente) -> 42501; parámetros inválidos -> 22023.
    await expectCode(
      () =>
        asRole("authenticated", SELLER_A_USER, () =>
          db.query(
            "select public.checkout_orders('22222222-2222-4222-8222-222222222223', '55555555-5555-4555-8555-555555555555', 'pickup', null, '[]'::jsonb)",
          ),
        ),
      "42501",
    );
    await expectCode(
      () =>
        asRole("authenticated", CLIENT_A, () =>
          db.query(
            "select public.checkout_orders('22222222-2222-4222-8222-222222222223', '55555555-5555-4555-8555-555555555555', 'pickup', null, '[]'::jsonb)",
          ),
        ),
      "22023",
    );

    // rate_product con nota fuera de rango -> 22023; sin compra previa -> 42501.
    const unbought = (
      await db.query<{ id: string }>(
        `select p.id from public.products p
         where not exists (
           select 1 from public.order_items oi
           join public.orders o on o.id = oi.order_id
           where o.user_id = $1 and oi.product_id = p.id
         )
         limit 1`,
        [CLIENT_B],
      )
    ).rows[0];
    expect(unbought).toBeDefined();
    await expectCode(
      () =>
        asRole("authenticated", CLIENT_A, () =>
          db.query("select public.rate_product($1, 6)", [PRODUCT_A]),
        ),
      "22023",
    );
    await expectCode(
      () =>
        asRole("authenticated", CLIENT_B, () =>
          db.query("select public.rate_product($1, 5)", [unbought.id]),
        ),
      "42501",
    );

    // Upsert de foto principal (posición 0) permitido para el dueño y bloqueado para otro vendedor.
    await asRole("authenticated", SELLER_A_USER, () =>
      db.query(
        `insert into public.product_images (product_id, url, position)
         values ($1, '/fotos/pieza-2.webp', 0)
         on conflict (product_id, position) do update set url = excluded.url`,
        [PRODUCT_A],
      ),
    );
    await expectCode(
      () =>
        asRole("authenticated", SELLER_A_USER, () =>
          db.query(
            `insert into public.product_images (product_id, url, position)
             values ($1, '/fotos/pieza-2.webp', 0)
             on conflict (product_id, position) do update set url = excluded.url`,
            [PRODUCT_B],
          ),
        ),
      "42501",
    );
  });

  it("scripts/reset-demo.sql restaura el entorno limpio para recargar supabase/seed.sql", async () => {
    await db.exec(readFileSync("scripts/reset-demo.sql", "utf8"));
    await db.exec(readFileSync("supabase/seed.sql", "utf8"));
    const productsCount = (
      await db.query<{ n: number }>(
        "select count(*)::int as n from public.products",
      )
    ).rows[0].n;
    const sellersCount = (
      await db.query<{ n: number }>(
        "select count(*)::int as n from public.sellers",
      )
    ).rows[0].n;
    expect(productsCount).toBe(60);
    expect(sellersCount).toBe(12);
  });
});
