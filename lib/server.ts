import { cookies } from "next/headers";
import { randomUUID } from "node:crypto";
import { createMemoryState, memoryStore, type MemoryState } from "./store/memory";
import { supabaseStore } from "./store/supabase";
import type { Store } from "./store/types";
import type { Profile } from "./types";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
export const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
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

/** La única decisión de modo: con variables de Supabase, Supabase; si no, demo. */
function openStore(jar: Awaited<ReturnType<typeof cookies>>): Store {
  if (url && key) return supabaseStore(url, key, jar);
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
  const store = openStore(jar);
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
