// API headless de la vitrina. Solo traduce HTTP: lee parámetros, valida
// (lib/validacion), autoriza, llama a la Tienda (lib/store) y a las vistas del
// catálogo (lib/catalogo), y responde con las formas de lib/contrato.
import { NextResponse } from "next/server";
import { analytics } from "@/lib/algorithms";
import { descriptionAnswer, shoppingAnswer } from "@/lib/assistant";
import {
  filtersFrom,
  homeView,
  localesView,
  localView,
  productView,
  searchCatalog,
} from "@/lib/catalogo";
import type {
  AssistantResponse,
  AuthResponse,
  CatalogResponse,
  DescriptionResponse,
  ErrorResponse,
  HomeResponse,
  InterestsResponse,
  LocalesResponse,
  LocalResponse,
  MediaResponse,
  MeResponse,
  Ok,
  ProductDetail,
  SellerResponse,
} from "@/lib/contrato";
import { AppError, fail } from "@/lib/errors";
import {
  context,
  guestInterests,
  setGuestInterests,
  type Context,
} from "@/lib/server";
import type { Order, Recommendation, Role } from "@/lib/types";
import {
  parseCheckout,
  parseCredentials,
  parseDescriptionRequest,
  parseEvents,
  parseInterests,
  parseProductChange,
  parseQuestion,
  parseReview,
  parseStatusChange,
  parseUpload,
} from "@/lib/validacion";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Params = { params: Promise<{ path?: string[] }> };

const answer = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
const ok: Ok = { ok: true };

const hasRole = (ctx: Context, role: Role) => {
  if (!ctx.user) fail(401, "Inicia sesión para continuar.");
  if (ctx.user!.role !== role)
    fail(403, "Tu cuenta no tiene acceso a esta sección.");
  return ctx.user!;
};
async function shopFor(ctx: Context) {
  const user = hasRole(ctx, "vendedor");
  const shop = await ctx.store.sellerOf(user);
  if (!shop) fail(403, "Falta vincular esta cuenta con un taller.");
  return shop!;
}
async function assertCategories(ctx: Context, ids: string[]) {
  const known = new Set((await ctx.store.categories()).map((c) => c.id));
  if (ids.some((id) => !known.has(id))) fail(400, "Categoría inválida.");
}

// Límite del asistente: 10 consultas por minuto por usuario o sesión.
const throttle = new Map<string, { window: number; count: number }>();
function limitAI(ctx: Context) {
  const now = Date.now();
  for (const [id, value] of throttle)
    if (value.window <= now) throttle.delete(id);
  const id = ctx.user?.id || ctx.session;
  const current = throttle.get(id) ?? { window: now + 60_000, count: 0 };
  if (current.count >= 10)
    fail(429, "Espera un minuto para volver a usar el asistente.");
  current.count++;
  throttle.set(id, current);
}

async function handle(task: () => Promise<NextResponse>) {
  try {
    return await task();
  } catch (error) {
    if (error instanceof AppError)
      return answer(
        { error: error.message } satisfies ErrorResponse,
        error.status,
      );
    console.error(error);
    return answer(
      {
        error: "No pudimos completar la solicitud. Intenta nuevamente.",
      } satisfies ErrorResponse,
      500,
    );
  }
}

export async function GET(request: Request, options: Params) {
  return handle(async () => {
    const [section, id] = (await options.params).path ?? [];
    const ctx = await context(request);
    const { store } = ctx;
    const params = new URL(request.url).searchParams;
    const ranking = (catalog: Awaited<ReturnType<typeof store.catalog>>) =>
      store.recommendations(ctx.user, guestInterests(ctx), catalog);
    switch (section) {
      case "me":
        return answer({
          user: ctx.user,
          demo: store.mode === "demo",
        } satisfies MeResponse);
      case "home": {
        const catalog = await store.catalog();
        return answer(
          homeView(catalog, await ranking(catalog)) satisfies HomeResponse,
        );
      }
      case "locales": {
        const catalog = await store.catalog();
        if (id) {
          const local = localView(catalog, id);
          if (!local) fail(404, "No encontramos este local.");
          return answer(local satisfies LocalResponse | null);
        }
        const f = filtersFrom(params);
        return answer(localesView(catalog, f) satisfies LocalesResponse);
      }
      case "catalog":
        return answer(
          searchCatalog(
            await store.catalog(),
            filtersFrom(params),
          ) satisfies CatalogResponse,
        );
      case "products": {
        const catalog = await store.catalog();
        const found = catalog.products.find((p) => p.slug === id);
        if (!found) fail(404, "Esta pieza ya no está en la vitrina.");
        const product = await store.withModel(found!);
        const [personal, alsoBought] = await Promise.all([
          ranking(catalog),
          store.coPurchases(product, catalog),
        ]);
        return answer(
          productView(
            catalog,
            product,
            personal,
            alsoBought,
          ) satisfies ProductDetail,
        );
      }
      case "recommendations":
        return answer(
          (await ranking(await store.catalog())) satisfies Recommendation[],
        );
      case "interests": {
        let saved = guestInterests(ctx);
        if (ctx.user)
          saved = [
            ...new Set([...saved, ...(await store.savedInterests(ctx.user))]),
          ];
        return answer({
          saved,
          categories: await store.categories(),
        } satisfies InterestsResponse);
      }
      case "orders": {
        const user = hasRole(ctx, "cliente");
        return answer(
          (await store.ordersOf({ user_id: user.id })) satisfies Order[],
        );
      }
      case "seller": {
        const seller = await shopFor(ctx);
        const [workspace, orders] = await Promise.all([
          store.sellerWorkspace(seller),
          store.ordersOf({ seller_id: seller.id }),
        ]);
        return answer({
          seller,
          ...workspace,
          orders,
        } satisfies SellerResponse);
      }
      case "admin": {
        hasRole(ctx, "admin");
        const since = new Date(Date.now() - 30 * 86400000).toISOString();
        const { events, orders, sellers } = await store.adminData(since);
        return answer(analytics(events, orders, sellers));
      }
      default:
        fail(404, "Ruta desconocida.");
    }
    return answer({ error: "Ruta desconocida." }, 404);
  });
}

export async function POST(request: Request, options: Params) {
  return handle(async () => {
    const origin = request.headers.get("origin");
    if (origin && new URL(origin).host !== new URL(request.url).host)
      fail(403, "Origen inválido.");
    const [section, action] = (await options.params).path ?? [];
    const ctx = await context(request);
    const { store } = ctx;
    if (section === "seller" && action === "media") {
      await shopFor(ctx);
      const file = await parseUpload((await request.formData()).get("image"));
      return answer({
        url: await store.uploadMedia(
          ctx.user!,
          file.bytes,
          file.mime,
          file.extension,
        ),
      } satisfies MediaResponse);
    }
    const body = (await request.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    if (!body || Array.isArray(body) || typeof body !== "object")
      fail(400, "Solicitud inválida.");
    switch (section) {
      case "auth": {
        if (action === "logout") {
          await store.logout();
          return answer(ok);
        }
        const { email, password, name } = parseCredentials(body, action);
        if (action === "signup") {
          const created = await store.signup(name, email, password);
          if (!created)
            fail(
              409,
              "No pudimos registrar ese correo. Puede que ya tenga una cuenta.",
            );
          return answer(created satisfies AuthResponse | null);
        }
        const profile = await store.login(email, password);
        if (!profile)
          fail(
            401,
            "Correo o contraseña incorrectos. Confirma tu correo si te registraste recién.",
          );
        return answer({ role: profile!.role } satisfies AuthResponse);
      }
      case "events": {
        for (const event of parseEvents(body))
          await store.track(ctx.session, ctx.user, event.kind, event.productId);
        return answer(ok);
      }
      case "interests": {
        const ids = parseInterests(body);
        await assertCategories(ctx, ids);
        if (ctx.user) await store.saveInterests(ctx.user, ids);
        setGuestInterests(ctx, ctx.user ? [] : ids);
        return answer(ok);
      }
      case "assistant": {
        const message = parseQuestion(body);
        limitAI(ctx);
        return answer(
          (await shoppingAnswer(
            message,
            (await store.catalog()).products,
          )) satisfies AssistantResponse,
        );
      }
      case "reviews": {
        const user = hasRole(ctx, "cliente");
        const { productId, rating } = parseReview(body);
        await store.rate(user, productId, rating);
        return answer(ok);
      }
      case "checkout": {
        const user = hasRole(ctx, "cliente");
        const input = parseCheckout(body);
        return answer(
          (await store.checkout(user, ctx.session, input)) satisfies Order[],
          201,
        );
      }
      case "seller": {
        const seller = await shopFor(ctx);
        if (action === "description") {
          const request = parseDescriptionRequest(body);
          limitAI(ctx);
          return answer(
            (await descriptionAnswer(request)) satisfies DescriptionResponse,
          );
        }
        if (action === "orders") {
          const { id, status } = parseStatusChange(body);
          await store.setOrderStatus(seller, id, status);
          return answer(ok);
        }
        if (action !== "products") fail(404, "Ruta desconocida.");
        const change = parseProductChange(body, store.isAllowedImage);
        if (change.kind === "archive") {
          await store.archiveProduct(seller, change.id);
          return answer(ok);
        }
        await assertCategories(ctx, [change.input.category_id]);
        await store.saveProduct(seller, change);
        return answer(ok);
      }
      default:
        fail(404, "Ruta desconocida.");
    }
    return answer({ error: "Ruta desconocida." }, 404);
  });
}
