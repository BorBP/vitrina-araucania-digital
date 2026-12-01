// API headless de la vitrina. Traduce HTTP (validar, autorizar, responder) y
// delega los datos y las reglas a la Tienda (lib/store). No sabe si está en
// modo demo o en Supabase.
import { NextResponse } from "next/server";
import { analytics, similarity } from "@/lib/algorithms";
import { descriptionAnswer, shoppingAnswer } from "@/lib/assistant";
import { AppError, fail } from "@/lib/errors";
import {
  context,
  guestInterests,
  setGuestInterests,
  uuidPattern,
  type Context,
} from "@/lib/server";
import type {
  Checkout,
  EventKind,
  OrderStatus,
  Product,
  ProductInput,
  Role,
} from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Params = { params: Promise<{ path?: string[] }> };

const eventTypes = new Set([
  "visit",
  "view",
  "add_to_cart",
  "rec_click",
  "rec_impression",
]);
const answer = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
const hasRole = (ctx: Context, role: Role) => {
  if (!ctx.user) fail(401, "Inicia sesión para continuar.");
  if (ctx.user!.role !== role)
    fail(403, "Tu cuenta no tiene acceso a esta sección.");
  return ctx.user!;
};
const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
const popular = (a: Product, b: Product) =>
  b.recent_sales - a.recent_sales ||
  b.recent_rating - a.recent_rating ||
  a.id.localeCompare(b.id);
const text = (input: unknown, max: number) =>
  typeof input === "string" ? input.trim().slice(0, max) : "";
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

async function shopFor(ctx: Context) {
  const user = hasRole(ctx, "vendedor");
  const shop = await ctx.store.sellerOf(user);
  if (!shop) fail(403, "Falta vincular esta cuenta con un taller.");
  return shop!;
}

async function handle(task: () => Promise<NextResponse>) {
  try {
    return await task();
  } catch (error) {
    if (error instanceof AppError)
      return answer({ error: error.message }, error.status);
    console.error(error);
    return answer(
      { error: "No pudimos completar la solicitud. Intenta nuevamente." },
      500,
    );
  }
}

function validCheckout(input: Checkout) {
  const validItems =
    Array.isArray(input.items) &&
    input.items.length >= 1 &&
    input.items.length <= 30 &&
    input.items.every(
      (i) =>
        i &&
        typeof i.product_id === "string" &&
        uuidPattern.test(i.product_id) &&
        Number.isInteger(i.quantity) &&
        i.quantity > 0 &&
        i.quantity <= 20 &&
        Number.isInteger(i.expected_price) &&
        i.expected_price > 0 &&
        i.expected_price <= 10_000_000,
    );
  return (
    validItems &&
    new Set(input.items.map((i) => i.product_id)).size === input.items.length &&
    typeof input.request_id === "string" &&
    uuidPattern.test(input.request_id) &&
    ["pickup", "shipping"].includes(input.delivery) &&
    (input.delivery !== "shipping" ||
      (typeof input.address === "string" &&
        input.address.trim().length >= 8 &&
        input.address.length <= 250))
  );
}

function imageMatchesType(bytes: Buffer, kind: string) {
  if (kind === "jpeg")
    return bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  if (kind === "png")
    return bytes
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (kind === "webp")
    return (
      bytes.toString("ascii", 0, 4) === "RIFF" &&
      bytes.toString("ascii", 8, 12) === "WEBP"
    );
  const brand = bytes.toString("ascii", 4, 12);
  return brand === "ftypavif" || brand === "ftypavis";
}

export async function GET(request: Request, options: Params) {
  return handle(async () => {
    const [section, id] = (await options.params).path ?? [];
    const ctx = await context(request);
    const { store } = ctx;
    const query = new URL(request.url).searchParams;
    switch (section) {
      case "me":
        return answer({ user: ctx.user, demo: store.mode === "demo" });
      case "home": {
        const catalog = await store.catalog();
        return answer({
          categories: catalog.categories,
          sellers: catalog.sellers.filter((s) => s.featured),
          popular: catalog.products
            .filter((p) => p.stock > 0)
            .sort(popular)
            .slice(0, 4),
          recommended: (
            await store.recommendations(ctx.user, guestInterests(ctx), catalog)
          ).slice(0, 4),
        });
      }
      case "locales": {
        const catalog = await store.catalog();
        if (id) {
          const seller = catalog.sellers.find((local) => local.id === id);
          if (!seller) fail(404, "No encontramos este local.");
          return answer({
            seller,
            products: catalog.products
              .filter((p) => p.seller_id === id)
              .sort(popular),
          });
        }
        const locales = catalog.sellers
          .filter(
            (local) =>
              query.get("historical") !== "1" ||
              local.origen === "ex_locatario_mercado",
          )
          .filter(
            (local) =>
              !query.get("sector") || local.sector === query.get("sector"),
          )
          .sort((a, b) => a.local_number - b.local_number);
        return answer({
          locales,
          sectors: [
            ...new Set(catalog.sellers.map((local) => local.sector)),
          ].sort((a, b) => a.localeCompare(b, "es-CL")),
        });
      }
      case "catalog": {
        const catalog = await store.catalog();
        const q = normalize(query.get("q") ?? "");
        const match = catalog.products.filter((p) => {
          const searchable = normalize(
            [
              p.name,
              p.description,
              p.material,
              p.category.name,
              p.seller.name,
              p.seller.artisan,
              p.seller.commune,
              p.seller.sector,
              "local " + p.seller.local_number,
            ].join(" "),
          );
          return (
            (!q || q.split(/\s+/).every((word) => searchable.includes(word))) &&
            (!query.get("category") ||
              p.category.slug === query.get("category")) &&
            (!query.get("material") || p.material === query.get("material")) &&
            (!query.get("commune") ||
              p.seller.commune === query.get("commune")) &&
            (!query.get("seller") || p.seller_id === query.get("seller")) &&
            (query.get("historical") !== "1" ||
              p.seller.origen === "ex_locatario_mercado") &&
            (!query.get("sector") || p.seller.sector === query.get("sector")) &&
            (!query.get("min") || p.price >= Number(query.get("min"))) &&
            (!query.get("max") || p.price <= Number(query.get("max")))
          );
        });
        const sort = query.get("sort");
        match.sort(
          sort === "price_asc"
            ? (a, b) => a.price - b.price
            : sort === "price_desc"
              ? (a, b) => b.price - a.price
              : popular,
        );
        return answer({
          products: match,
          categories: catalog.categories,
          sellers: catalog.sellers,
          materials: [...new Set(catalog.products.map((p) => p.material))].sort(
            (a, b) => a.localeCompare(b, "es"),
          ),
        });
      }
      case "products": {
        const catalog = await store.catalog();
        const found = catalog.products.find((p) => p.slug === id);
        if (!found) fail(404, "Esta pieza ya no está en la vitrina.");
        const product = await store.withModel(found!);
        const similar = catalog.products
          .filter((p) => p.id !== product.id && p.stock > 0)
          .sort(
            (a, b) =>
              similarity(product, b) - similarity(product, a) || popular(a, b),
          )
          .slice(0, 4);
        const [ranking, coPurchaseIds] = await Promise.all([
          store.recommendations(ctx.user, guestInterests(ctx), catalog),
          store.coPurchases(product, catalog),
        ]);
        const byId = new Map(catalog.products.map((p) => [p.id, p]));
        return answer({
          product,
          similar,
          recommended: ranking
            .filter((entry) => entry.product.id !== product.id)
            .slice(0, 4),
          alsoBought: coPurchaseIds.flatMap((pid) => {
            const entry = byId.get(pid);
            return entry?.stock ? [entry] : [];
          }),
        });
      }
      case "recommendations":
        return answer(
          await store.recommendations(
            ctx.user,
            guestInterests(ctx),
            await store.catalog(),
          ),
        );
      case "interests": {
        let saved = guestInterests(ctx);
        if (ctx.user)
          saved = [
            ...new Set([...saved, ...(await store.savedInterests(ctx.user))]),
          ];
        return answer({ saved, categories: (await store.catalog()).categories });
      }
      case "orders": {
        const user = hasRole(ctx, "cliente");
        return answer(await store.ordersOf({ user_id: user.id }));
      }
      case "seller": {
        const seller = await shopFor(ctx);
        const [workspace, orders] = await Promise.all([
          store.sellerWorkspace(seller),
          store.ordersOf({ seller_id: seller.id }),
        ]);
        return answer({ seller, ...workspace, orders });
      }
      case "admin": {
        hasRole(ctx, "admin");
        const since = new Date(Date.now() - 30 * 86400000).toISOString();
        const { events, orders, sellers } = await store.adminData(since);
        return answer(analytics(events, orders, sellers));
      }
      default:
        return answer({ error: "Ruta desconocida." }, 404);
    }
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
      const file = (await request.formData()).get("image");
      if (
        !(file instanceof File) ||
        !["image/jpeg", "image/png", "image/webp", "image/avif"].includes(
          file.type,
        ) ||
        file.size < 1 ||
        file.size > 3 * 1024 * 1024
      )
        fail(400, "Sube una foto JPG, PNG, WebP o AVIF de hasta 3 MB.");
      const image = file as File;
      const bytes = Buffer.from(await image.arrayBuffer());
      const kind = image.type.split("/")[1];
      if (!imageMatchesType(bytes, kind))
        fail(400, "El contenido del archivo no corresponde al formato indicado.");
      return answer({
        url: await store.uploadMedia(ctx.user!, bytes, image.type, kind),
      });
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
          return answer({ ok: true });
        }
        const email = text(body.email, 200).toLowerCase();
        const password = typeof body.password === "string" ? body.password : "";
        if (
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
          password.length < 8 ||
          password.length > 128
        )
          fail(400, "Revisa el correo y la contraseña.");
        if (action === "signup") {
          const name = text(body.name, 100);
          if (name.length < 2) fail(400, "Ingresa un nombre.");
          const created = await store.signup(name, email, password);
          if (!created)
            fail(409, "No pudimos registrar ese correo. Puede que ya tenga una cuenta.");
          return answer(created);
        }
        if (action !== "login") fail(404, "Ruta desconocida.");
        const profile = await store.login(email, password);
        if (!profile)
          fail(
            401,
            "Correo o contraseña incorrectos. Confirma tu correo si te registraste recién.",
          );
        return answer({ role: profile!.role });
      }
      case "events": {
        const events = Array.isArray(body.events) ? body.events : [body];
        if (events.length < 1 || events.length > 20)
          fail(400, "Cantidad de eventos inválida.");
        for (const event of events) {
          const kind = text(event?.kind, 30);
          const product = text(event?.product_id, 40);
          if (
            !eventTypes.has(kind) ||
            (kind !== "visit" && !uuidPattern.test(product))
          )
            fail(400, "Evento inválido.");
          await store.track(
            ctx.session,
            ctx.user,
            kind as EventKind,
            kind === "visit" ? null : product,
          );
        }
        return answer({ ok: true });
      }
      case "interests": {
        const input = Array.isArray(body.categories) ? body.categories : [];
        if (
          input.length > 20 ||
          input.some((id) => typeof id !== "string" || !uuidPattern.test(id))
        )
          fail(400, "Preferencias inválidas.");
        const ids = [...new Set(input as string[])];
        const allowed = (await store.catalog()).categories;
        if (ids.some((id) => !allowed.some((cat) => cat.id === id)))
          fail(400, "Categoría inválida.");
        if (ctx.user) await store.saveInterests(ctx.user, ids);
        setGuestInterests(ctx, ctx.user ? [] : ids);
        return answer({ ok: true });
      }
      case "assistant": {
        const message = text(body.message, 350);
        if (message.length < 3) fail(400, "Cuéntanos qué estás buscando.");
        limitAI(ctx);
        return answer(
          await shoppingAnswer(message, (await store.catalog()).products),
        );
      }
      case "reviews": {
        const user = hasRole(ctx, "cliente");
        const product = text(body.product_id, 40);
        const rating = Number(body.rating);
        if (
          !uuidPattern.test(product) ||
          !Number.isInteger(rating) ||
          rating < 1 ||
          rating > 5
        )
          fail(400, "Selecciona una valoración entre 1 y 5.");
        await store.rate(user, product, rating);
        return answer({ ok: true });
      }
      case "checkout": {
        const user = hasRole(ctx, "cliente");
        const input = body as unknown as Checkout;
        if (!validCheckout(input))
          fail(400, "Revisa tu carrito y los datos de entrega.");
        if (input.payment === "declined")
          fail(402, "Pago simulado rechazado. Puedes volver a intentar.");
        if (input.payment !== "approved")
          fail(400, "Selecciona el pago de prueba.");
        return answer(await store.checkout(user, ctx.session, input), 201);
      }
      case "seller": {
        const seller = await shopFor(ctx);
        if (action === "description") {
          const name = text(body.name, 120),
            material = text(body.material, 100);
          if (!name || !material) fail(400, "Escribe un nombre y un material.");
          limitAI(ctx);
          return answer(
            await descriptionAnswer({
              name,
              material,
              detail: text(body.detail, 350),
            }),
          );
        }
        if (action === "orders") {
          const id = text(body.id, 40);
          const status = text(body.status, 20);
          if (
            !uuidPattern.test(id) ||
            !["preparing", "completed"].includes(status)
          )
            fail(400, "Estado inválido.");
          await store.setOrderStatus(seller, id, status as OrderStatus);
          return answer({ ok: true });
        }
        if (action !== "products") fail(404, "Ruta desconocida.");
        const id = text(body.id, 40);
        if (id && !uuidPattern.test(id)) fail(400, "Producto inválido.");
        if (body.archive === true && id) {
          await store.archiveProduct(seller, id);
          return answer({ ok: true });
        }
        const input: ProductInput = {
          name: text(body.name, 120),
          description: text(body.description, 3000),
          material: text(body.material, 100),
          category_id: text(body.category_id, 40),
          price: Number(body.price),
          stock: Number(body.stock),
          image:
            typeof body.image === "string" && body.image
              ? body.image
              : "/fotos/rubro-ceramica.webp",
          active: body.active !== false,
        };
        if (
          !input.name ||
          !input.description ||
          !input.material ||
          !uuidPattern.test(input.category_id) ||
          !Number.isInteger(input.price) ||
          input.price < 1 ||
          input.price > 10000000 ||
          !Number.isInteger(input.stock) ||
          input.stock < 0 ||
          input.stock > 100000 ||
          !store.isAllowedImage(input.image)
        )
          fail(
            400,
            "Completa los datos y revisa el precio, el stock y la imagen.",
          );
        if (
          !(await store.catalog()).categories.some(
            (c) => c.id === input.category_id,
          )
        )
          fail(400, "Categoría inválida.");
        await store.saveProduct(seller, {
          id: id || undefined,
          input,
          expectedStock:
            typeof body.expected_stock === "number"
              ? body.expected_stock
              : undefined,
        });
        return answer({ ok: true });
      }
      default:
        return answer({ error: "Ruta desconocida." }, 404);
    }
  });
}
