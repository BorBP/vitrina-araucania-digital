import { cookies } from "next/headers";
import { randomUUID } from "node:crypto";
import {
  filtersFrom,
  homeView,
  productView,
  searchCatalog,
  type CatalogFilters,
} from "./catalogo";
import {
  createMemoryState,
  memoryStore,
  type MemoryState,
} from "./store/memory";
import { supabaseStore } from "./store/supabase";
import type { CookieJar, Store } from "./store/types";
import type { Profile } from "./types";
import { uuidPattern } from "./validacion";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const safeCookie = {
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  secure: process.env.NODE_ENV === "production",
};

// El estado demo vive mientras viva el proceso (y sobrevive a recargas en dev).
const runtime = globalThis as typeof globalThis & {
  vitrinaData?: MemoryState;
};

// Supabase gratuito se pausa por inactividad: si no responde, la vitrina sigue
// en modo demo en vez de mostrar errores. Se vuelve a probar cada minuto.
let health = { ok: false, checkedAt: 0 };
async function supabaseUp(): Promise<boolean> {
  if (Date.now() - health.checkedAt < 60_000) return health.ok;
  const ok = await fetch(`${url}/auth/v1/health`, {
    headers: { apikey: key! },
    signal: AbortSignal.timeout(3000),
  }).then(
    (r) => r.ok,
    () => false,
  );
  if (!ok) console.warn("Supabase no responde: se usa el modo demo.");
  health = { ok, checkedAt: Date.now() };
  return ok;
}

/** La única decisión de modo: con Supabase configurado y en línea, Supabase; si no, demo. */
async function openStore(jar: CookieJar): Promise<Store> {
  if (url && key && (await supabaseUp())) return supabaseStore(url, key, jar);
  const state = (runtime.vitrinaData ??= createMemoryState());
  return memoryStore(
    state,
    jar,
    process.env.DEMO_SESSION_SECRET || state.sessionSecret,
    safeCookie,
  );
}

export async function context(request: Request) {
  const jar = await cookies();
  const store = await openStore(jar);
  const supplied = request.headers.get("x-vitrina-session") ?? "";
  const session = uuidPattern.test(supplied) ? supplied : randomUUID();
  const user: Profile | null = await store.currentUser();
  return { store, user, session, jar };
}
export type Context = Awaited<ReturnType<typeof context>>;

/** Intereses de quien navega sin cuenta (cookie, no base de datos). */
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

/** Lectura inicial desde Server Components sin mutar cookies en renderizado RSC. */
async function readOnlyServerContext() {
  const jar = await cookies();
  const readOnlyJar: CookieJar = {
    get: (name) => jar.get(name),
    getAll: () => jar.getAll(),
    set: () => {},
    delete: () => {},
  };
  const store = await openStore(readOnlyJar);
  const user = await store.currentUser();
  const interests = (readOnlyJar.get("va-interests")?.value ?? "")
    .split(",")
    .filter((id) => uuidPattern.test(id));
  return { store, user, interests };
}

export async function serverSession() {
  const { store, user } = await readOnlyServerContext();
  return {
    user,
    demo: store.mode === "demo",
    demoNotice:
      store.mode === "demo" || process.env.VITRINA_PUBLIC_DEMO === "1",
  };
}

export async function serverHomeData() {
  const { store, user, interests } = await readOnlyServerContext();
  const catalog = await store.catalog();
  const ranking = await store.recommendations(user, interests, catalog);
  return {
    data: homeView(catalog, ranking),
    userId: user?.id ?? null,
  };
}

export async function serverCatalogData(filters: CatalogFilters) {
  const { store } = await readOnlyServerContext();
  return searchCatalog(await store.catalog(), filters);
}

export function filtersFromRecord(
  record: Record<string, string | string[] | undefined>,
) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(record)) {
    const first = Array.isArray(value) ? value[0] : value;
    if (first !== undefined) params.set(key, first);
  }
  return { query: params.toString(), filters: filtersFrom(params) };
}

export async function serverProductData(slug: string) {
  const { store, user, interests } = await readOnlyServerContext();
  const catalog = await store.catalog();
  const product = catalog.products.find((p) => p.slug === slug);
  if (!product) return null;
  const [personal, alsoBought] = await Promise.all([
    store.recommendations(user, interests, catalog),
    store.coPurchases(product, catalog),
  ]);
  return productView(catalog, product, personal, alsoBought);
}
