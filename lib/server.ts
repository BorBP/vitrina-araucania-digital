import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { randomUUID } from "node:crypto";
import { demo, demoCatalog, demoIdentity, demoTrack, signDemo } from "./demo";
import { recommend } from "./algorithms";
import type {
  Catalog,
  Category,
  EventKind,
  Product,
  Profile,
  Recommendation,
  Seller,
} from "./types";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
export const isDemo = !url || !key;
export const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const safeCookie = {
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  secure: process.env.NODE_ENV === "production",
};
export const slugify = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export async function context(request: Request) {
  const jar = await cookies();
  const db = !isDemo
    ? createServerClient(url!, key!, {
        cookies: {
          getAll: () => jar.getAll(),
          setAll: (changes) =>
            changes.forEach(({ name, value, options }) =>
              jar.set(name, value, options),
            ),
        },
      })
    : null;
  const supplied = request.headers.get("x-vitrina-session") ?? "";
  const session = uuidPattern.test(supplied) ? supplied : randomUUID();
  let user: Profile | null = null;
  if (
    db &&
    jar
      .getAll()
      .some((c) => c.name.startsWith("sb-") && c.name.includes("-auth-token"))
  ) {
    const { data } = await db.auth.getUser();
    if (data.user) {
      const { data: profile } = await db
        .from("profiles")
        .select("id,name,role")
        .eq("id", data.user.id)
        .maybeSingle();
      user = profile as Profile | null;
    }
  } else if (!db) {
    user = demoIdentity(jar.get("va-demo-auth")?.value);
  }
  return { db, user, session, jar };
}
export type Context = Awaited<ReturnType<typeof context>>;
export function setDemoAuth(ctx: Context, id: string) {
  ctx.jar.set("va-demo-auth", signDemo(id), {
    ...safeCookie,
    maxAge: 3600 * 24,
  });
}
export function clearDemoAuth(ctx: Context) {
  ctx.jar.delete("va-demo-auth");
}
export function guestInterests(ctx: Context) {
  return (ctx.jar.get("va-interests")?.value ?? "")
    .split(",")
    .filter((id) => uuidPattern.test(id));
}
export function setGuestInterests(ctx: Context, values: string[]) {
  ctx.jar.set("va-interests", values.join(","), {
    ...safeCookie,
    maxAge: 3600 * 24 * 90,
  });
}

export function rows<T>(result: {
  data: unknown;
  error: { message: string } | null;
}): T {
  if (result.error) throw Error(result.error.message);
  return result.data as T;
}

export async function catalog(ctx: Context): Promise<Catalog> {
  if (!ctx.db) return demoCatalog();
  const [products, sellers, categories] = await Promise.all([
    ctx.db.from("catalog_products").select().order("id"),
    ctx.db.from("sellers").select().order("id"),
    ctx.db.from("categories").select().order("id"),
  ]);
  return {
    products: rows<Omit<Product, "model_url">[]>(products).map((product) => ({
      ...product,
      model_url: null,
    })),
    sellers: rows<Seller[]>(sellers),
    categories: rows<Category[]>(categories),
  };
}
export async function recommendations(ctx: Context, store: Catalog) {
  const preferences = guestInterests(ctx);
  if (!ctx.db) {
    const interests = ctx.user
      ? demo.interests
          .filter((i) => i.user_id === ctx.user!.id)
          .map((i) => i.category_id)
      : [];
    return recommend(
      demoCatalog(true).products,
      demo.interactions,
      ctx.user?.id,
      [...preferences, ...interests],
    ).slice(0, 8);
  }
  const raw = rows<({ product_id: string } & Recommendation["scores"])[]>(
    await ctx.db.rpc("get_recommendations", {
      user_id: ctx.user?.id ?? null,
      p_interests: preferences,
      p_limit: 8,
    }),
  );
  const products = new Map(store.products.map((p) => [p.id, p]));
  return raw.flatMap(({ product_id, ...scores }) => {
    const product = products.get(product_id);
    return product ? [{ product, scores }] : [];
  });
}

export async function track(
  ctx: Context,
  kind: EventKind,
  product: string | null,
) {
  if (ctx.db) {
    rows(
      await ctx.db.rpc("track_event", {
        p_session: ctx.session,
        p_kind: kind,
        p_product: product,
      }),
    );
  } else if (
    !product ||
    demo.products.some((p) => p.id === product && p.active)
  ) {
    demoTrack({
      session_id: ctx.session,
      user_id: ctx.user?.id ?? null,
      kind,
      product_id: product,
      created_at: new Date().toISOString(),
    });
  }
}

export function safeImage(input: string, demoMode: boolean) {
  if (/^\/art\/[a-z0-9-]+\.svg$/i.test(input)) return true;
  if (demoMode)
    return (
      /^data:image\/(jpeg|png|webp|avif);base64,[A-Za-z0-9+/=]+$/.test(input) &&
      input.length < 5_600_000
    );
  try {
    const parsed = new URL(input);
    return (
      parsed.origin === new URL(url!).origin &&
      parsed.pathname.startsWith("/storage/v1/object/public/product-media/")
    );
  } catch {
    return false;
  }
}
