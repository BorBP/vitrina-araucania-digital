// Adaptador Supabase de la Tienda (producción). Las reglas que protegen datos
// (stock, estados, comisión, quién valora) se ejecutan en SQL dentro de la
// base, con RLS; este adaptador solo traduce llamadas y errores.
import { randomUUID } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminFromSql, type AdminAnalyticsSql } from "../algorithms";
import { MESSAGES } from "../comercio";
import { AppError } from "../errors";
import type {
  Category,
  Order,
  Product,
  Profile,
  Recommendation,
  Role,
  Seller,
} from "../types";
import { bundledImage, slugify, type CookieJar, type Store } from "./types";

const orderSelect = "*, items:order_items(product_id,name,quantity,unit_price)";
// Columnas públicas del local: nunca exponemos user_id fuera del servidor.
const sellerColumns =
  "id,name,artisan,commune,story,image,featured,origen,local_number,historical_stall,sector,is_demo";

type DbError = { message: string; code?: string };

function throwPgError(error: DbError): never {
  if (error.code === "42501") throw new AppError(403, error.message);
  if (error.code === "22023" || error.code === "23514")
    throw new AppError(400, error.message);
  if (error.code === "P0001") throw new AppError(409, error.message);
  throw Error(error.message);
}

function rows<T>(result: { data: unknown; error: DbError | null }): T {
  if (result.error) throwPgError(result.error);
  return result.data as T;
}

export function supabaseStore(url: string, key: string, jar: CookieJar): Store {
  const db: SupabaseClient = createServerClient(url, key, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (changes) =>
        changes.forEach(({ name, value, options }) =>
          jar.set(name, value, options),
        ),
    },
  });
  const profile = async (id: string) =>
    rows<Profile | null>(
      await db
        .from("profiles")
        .select("id,name,role")
        .eq("id", id)
        .maybeSingle(),
    );

  return {
    mode: "supabase",

    async currentUser() {
      const hasSession = jar
        .getAll()
        .some(
          (c) => c.name.startsWith("sb-") && c.name.includes("-auth-token"),
        );
      if (!hasSession) return null;
      const { data } = await db.auth.getUser();
      return data.user ? profile(data.user.id) : null;
    },
    async login(email, password) {
      const { data, error } = await db.auth.signInWithPassword({
        email,
        password,
      });
      if (error || !data.user) return null;
      return (
        (await profile(data.user.id)) ?? {
          id: data.user.id,
          name: email,
          role: "cliente" as Role,
        }
      );
    },
    async signup(name, email, password) {
      const { data, error } = await db.auth.signUp({
        email,
        password,
        options: { data: { name } },
      });
      if (error) return null;
      return { role: "cliente", confirmation: !data.session };
    },
    async logout() {
      await db.auth.signOut();
    },

    async catalog() {
      const [products, sellers, categories] = await Promise.all([
        db.from("catalog_products").select().order("id"),
        db.from("sellers").select(sellerColumns).order("id"),
        db.from("categories").select().order("id"),
      ]);
      return {
        products: rows<Product[]>(products),
        sellers: rows<Seller[]>(sellers),
        categories: rows<Category[]>(categories),
      };
    },
    async sellers() {
      return rows<Seller[]>(
        await db.from("sellers").select(sellerColumns).order("id"),
      );
    },
    async categories() {
      return rows<Category[]>(await db.from("categories").select().order("id"));
    },
    async recommendations(user, interests, catalog) {
      // get_recommendations suma por su cuenta los intereses guardados del usuario.
      const raw = rows<({ product_id: string } & Recommendation["scores"])[]>(
        await db.rpc("get_recommendations", {
          user_id: user?.id ?? null,
          p_interests: interests,
          p_limit: 8,
        }),
      );
      const byId = new Map(catalog.products.map((p) => [p.id, p]));
      return raw.flatMap(({ product_id, ...scores }) => {
        const product = byId.get(product_id);
        return product ? [{ product, scores }] : [];
      });
    },
    async coPurchases(product) {
      return rows<{ product_id: string }[]>(
        await db.rpc("get_co_purchases", { p_product: product.id }),
      ).map((entry) => entry.product_id);
    },
    isAllowedImage(input) {
      if (bundledImage(input)) return true;
      try {
        const parsed = new URL(input);
        return (
          parsed.origin === new URL(url).origin &&
          parsed.pathname.startsWith("/storage/v1/object/public/product-media/")
        );
      } catch {
        return false;
      }
    },

    async savedInterests() {
      // RLS limita la tabla a los intereses del usuario autenticado.
      return rows<{ category_id: string }[]>(
        await db.from("interests").select("category_id"),
      ).map((i) => i.category_id);
    },
    async saveInterests(_user, categoryIds) {
      rows(await db.rpc("save_interests", { p_categories: categoryIds }));
    },
    async track(session, _user, kind, productId) {
      rows(
        await db.rpc("track_event", {
          p_session: session,
          p_kind: kind,
          p_product: productId,
        }),
      );
    },
    async checkout(_user, session, input) {
      const result = await db.rpc("checkout_orders", {
        p_session: session,
        p_request: input.request_id,
        p_delivery: input.delivery,
        p_address: input.address ?? null,
        p_items: input.items,
      });
      if (result.error) throwPgError(result.error);
      return rows<Order[]>(
        await db
          .from("orders")
          .select(orderSelect)
          .in("id", result.data as string[])
          .order("id"),
      );
    },
    async rate(_user, productId, rating) {
      const { error } = await db.rpc("rate_product", {
        p_product: productId,
        p_rating: rating,
      });
      if (error) {
        if (error.code === "42501")
          throw new AppError(403, MESSAGES.reviewNeedsPurchase);
        throwPgError(error);
      }
    },
    async ordersOf(filter) {
      const [column, id] = Object.entries(filter)[0];
      return rows<Order[]>(
        await db
          .from("orders")
          .select(orderSelect)
          .eq(column, id)
          .order("created_at", { ascending: false })
          .limit(500),
      );
    },

    async sellerOf(user) {
      return rows<Seller | null>(
        await db
          .from("sellers")
          .select(sellerColumns)
          .eq("user_id", user.id)
          .maybeSingle(),
      );
    },
    async sellerWorkspace(seller) {
      const [products, categories] = await Promise.all([
        db
          .from("products")
          .select("*, category:categories(*)")
          .eq("seller_id", seller.id)
          .order("name"),
        db.from("categories").select().order("id"),
      ]);
      return {
        products: rows<Product[]>(products),
        categories: rows<Category[]>(categories),
      };
    },
    async setOrderStatus(_seller, orderId, status) {
      const { error } = await db.rpc("set_order_status", {
        p_order: orderId,
        p_status: status,
      });
      if (error) {
        if (error.code === "P0001")
          throw new AppError(409, MESSAGES.badTransition);
        throwPgError(error);
      }
    },
    async archiveProduct(seller, productId) {
      const archived = rows<{ id: string }[]>(
        await db
          .from("products")
          .update({ active: false })
          .eq("id", productId)
          .eq("seller_id", seller.id)
          .select("id"),
      );
      if (!archived.length) throw new AppError(404, MESSAGES.productNotFound);
    },
    async saveProduct(seller, { id, input, expectedStock }) {
      if (!id) {
        const created = rows<{ id: string }>(
          await db
            .from("products")
            .insert({
              ...input,
              seller_id: seller.id,
              slug: slugify(input.name) + "-" + randomUUID().slice(0, 8),
            })
            .select("id")
            .single(),
        );
        // Sincroniza la foto principal en product_images (posición 0) con la vista.
        rows(
          await db
            .from("product_images")
            .upsert(
              { product_id: created.id, url: input.image, position: 0 },
              { onConflict: "product_id,position" },
            ),
        );
        return;
      }
      const stockChanged =
        expectedStock === undefined || input.stock !== expectedStock;
      const { stock, ...fields } = input;
      let update = db
        .from("products")
        .update(stockChanged ? { ...fields, stock } : fields)
        .eq("id", id)
        .eq("seller_id", seller.id);
      if (stockChanged && expectedStock !== undefined)
        update = update.eq("stock", expectedStock);
      const updated = rows<{ id: string }[]>(await update.select("id"));
      if (!updated.length) throw new AppError(409, MESSAGES.productConflict);
      // Mantiene alineada la foto principal (posición 0) al reemplazarla desde el panel.
      rows(
        await db
          .from("product_images")
          .upsert(
            { product_id: id, url: input.image, position: 0 },
            { onConflict: "product_id,position" },
          ),
      );
    },
    async uploadMedia(user, bytes, mime, extension) {
      const bucket = db.storage.from("product-media");
      const path = user.id + "/" + randomUUID() + "." + extension;
      const { error } = await bucket.upload(path, bytes, {
        contentType: mime,
        cacheControl: "86400",
      });
      if (error) throw Error(error.message);
      return bucket.getPublicUrl(path).data.publicUrl;
    },

    async admin(days = 30) {
      const raw = rows<AdminAnalyticsSql>(
        await db.rpc("get_admin_analytics", { p_days: days }),
      );
      return adminFromSql(raw);
    },
  };
}
