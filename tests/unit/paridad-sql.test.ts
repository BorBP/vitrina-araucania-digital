// Paridad real: ejecuta las migraciones y la semilla de Supabase en un Postgres
// embebido (PGlite) y compara el SQL de producción con el TypeScript del
// adaptador en memoria, sobre los mismos datos.
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { coPurchases, recommend } from "@/lib/algorithms";
import type { Interaction, Order, Product } from "@/lib/types";

// Lo mínimo de Supabase que usan las migraciones: auth, storage, roles y pgcrypto.
const SUPABASE_STUBS = `
create role anon; create role authenticated; create role service_role;
create schema extensions;
create function extensions.gen_salt(text, int) returns text language sql as $$ select 'sal' $$;
create function extensions.crypt(text, text) returns text language sql as $$ select md5($1) $$;
create schema auth;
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
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean,
  file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
create function storage.foldername(text) returns text[] language sql as
  $$ select string_to_array($1, '/') $$;
`;

let db: PGlite;
const asUser = (id: string | null) =>
  db.query("select set_config('request.jwt.claim.sub', $1, false)", [id ?? ""]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUBS);
  const dir = "supabase/migrations/";
  for (const file of readdirSync(dir).sort())
    await db.exec(
      readFileSync(dir + file, "utf8").replace(
        /create extension if not exists pgcrypto[^;]*;/,
        "",
      ),
    );
  await db.exec(readFileSync("supabase/seed.sql", "utf8"));
}, 120_000);
afterAll(() => db?.close());

async function snapshot() {
  const products = (
    await db.query<Product>("select * from public.catalog_products")
  ).rows.map((p) => ({ ...p, recent_rating: Number(p.recent_rating) }));
  const interactions = (
    await db.query<Interaction>(
      "select user_id, product_id, kind, created_at::text from public.interactions",
    )
  ).rows;
  const orders = (
    await db.query<Order>(`
      select o.user_id, o.created_at::text,
        json_agg(json_build_object('product_id', i.product_id)) as items
      from public.orders o join public.order_items i on i.order_id = o.id
      group by o.id`)
  ).rows;
  return { products, interactions, orders };
}

describe("SQL de producción = TypeScript del modo demo", () => {
  it("get_recommendations da el mismo ranking y puntajes", async () => {
    const { products, interactions } = await snapshot();
    const users = (
      await db.query<{ user_id: string }>(
        "select distinct user_id from public.interactions order by 1 limit 12",
      )
    ).rows.map((r) => r.user_id);
    expect(users.length).toBeGreaterThan(3);

    for (const user of [null, ...users]) {
      await asUser(user);
      const sql = (
        await db.query<{ product_id: string; total: number }>(
          "select * from public.get_recommendations($1, '{}', 60)",
          [user],
        )
      ).rows;
      const interests = user
        ? (
            await db.query<{ category_id: string }>(
              "select category_id from public.interests where user_id = $1",
              [user],
            )
          ).rows.map((r) => r.category_id)
        : [];
      const ts = recommend(
        products,
        interactions,
        user ?? undefined,
        interests,
        Date.now(),
      );
      expect(
        sql.map((r) => r.product_id),
        `usuario ${user}`,
      ).toEqual(ts.map((r) => r.product.id));
      sql.forEach((row, i) =>
        expect(Number(row.total)).toBeCloseTo(ts[i].scores.total, 9),
      );
    }
  });

  it("get_co_purchases sugiere las mismas piezas", async () => {
    const { products, orders } = await snapshot();
    await asUser(null);
    for (const product of products) {
      const sql = (
        await db.query<{ product_id: string }>(
          "select * from public.get_co_purchases($1)",
          [product.id],
        )
      ).rows.map((r) => r.product_id);
      const ts = coPurchases(product, products, orders).map((p) => p.id);
      expect(sql, product.slug).toEqual(ts);
    }
  });
});
