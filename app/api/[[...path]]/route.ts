import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { analytics, coPurchases, similarity } from "@/lib/algorithms";
import { descriptionAnswer, shoppingAnswer } from "@/lib/assistant";
import {
  authenticateDemo,
  demo,
  demoCatalog,
  demoCheckout,
  registerDemo,
} from "@/lib/demo";
import {
  catalog,
  clearDemoAuth,
  context,
  guestInterests,
  isDemo,
  recommendations,
  rows,
  safeImage,
  setDemoAuth,
  setGuestInterests,
  slugify,
  track,
  uuidPattern,
  type Context,
} from "@/lib/server";
import type {
  Checkout,
  Event,
  EventKind,
  Order,
  Product,
  ProductInput,
  Role,
  Seller,
} from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const orderSelect = "*, items:order_items(product_id,name,quantity,unit_price)";
const eventTypes = new Set([
  "visit",
  "view",
  "add_to_cart",
  "rec_click",
  "rec_impression",
]);
const answer = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
const fail = (status: number, message: string): never => {
  throw new HttpError(status, message);
};
const hasRole = (ctx: Context, role: Role) => {
  if (!ctx.user) throw new HttpError(401, "Inicia sesión para continuar.");
  if (ctx.user.role !== role)
    throw new HttpError(403, "Tu cuenta no tiene acceso a esta sección.");
  return ctx.user;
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
const route = async (
  _request: Request,
  options: { params: Promise<{ path?: string[] }> },
) => (await options.params).path ?? [];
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

async function ordersFor(
  ctx: Context,
  key: "user_id" | "seller_id",
  id: string,
) {
  if (!ctx.db)
    return demo.orders
      .filter((o) => o[key] === id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  return rows<Order[]>(
    await ctx.db
      .from("orders")
      .select(orderSelect)
      .eq(key, id)
      .order("created_at", { ascending: false })
      .limit(500),
  );
}

async function shopFor(ctx: Context) {
  const user = hasRole(ctx, "vendedor");
  const shop = ctx.db
    ? rows<Seller | null>(
        await ctx.db
          .from("sellers")
          .select()
          .eq("user_id", user.id)
          .maybeSingle(),
      )
    : demo.sellers.find((s) => s.user_id === user.id);
  if (!shop)
    throw new HttpError(403, "Falta vincular esta cuenta con un taller.");
  return shop;
}

async function handle(task: () => Promise<NextResponse>) {
  try {
    return await task();
  } catch (error) {
    if (error instanceof HttpError)
      return answer({ error: error.message }, error.status);
    console.error(error);
    return answer(
      { error: "No pudimos completar la solicitud. Intenta nuevamente." },
      500,
    );
  }
}

export async function GET(
  request: Request,
  options: { params: Promise<{ path?: string[] }> },
) {
  return handle(async () => {
    const [section, id] = await route(request, options);
    const ctx = await context(request);
    const query = new URL(request.url).searchParams;
    switch (section) {
      case "me":
        return answer({ user: ctx.user, demo: isDemo });
      case "home": {
        const store = await catalog(ctx);
        return answer({
          categories: store.categories,
          sellers: store.sellers.filter((s) => s.featured),
          popular: store.products
            .filter((p) => p.stock > 0)
            .sort(popular)
            .slice(0, 4),
          recommended: (await recommendations(ctx, store)).slice(0, 4),
        });
      }
      case "locales": {
        const store = await catalog(ctx);
        if (id) {
          const seller = store.sellers.find((local) => local.id === id);
          if (!seller) throw new HttpError(404, "No encontramos este local.");
          return answer({
            seller,
            products: store.products
              .filter((p) => p.seller_id === id)
              .sort(popular),
          });
        }
        const locales = store.sellers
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
            ...new Set(store.sellers.map((local) => local.sector)),
          ].sort((a, b) => a.localeCompare(b, "es-CL")),
        });
      }
      case "catalog": {
        const store = await catalog(ctx);
        const q = normalize(query.get("q") ?? "");
        const match = store.products.filter((p) => {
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
          categories: store.categories,
          sellers: store.sellers,
          materials: [...new Set(store.products.map((p) => p.material))].sort(
            (a, b) => a.localeCompare(b, "es"),
          ),
        });
      }
      case "products": {
        const store = await catalog(ctx);
        const product = store.products.find((p) => p.slug === id);
        if (!product)
          throw new HttpError(404, "Esta pieza ya no está en la vitrina.");
        if (ctx.db) {
          const model = rows<Pick<Product, "model_url"> | null>(
            await ctx.db
              .from("products")
              .select("model_url")
              .eq("id", product.id)
              .maybeSingle(),
          );
          product.model_url = model?.model_url ?? null;
        }
        const similar = store.products
          .filter((p) => p.id !== product.id && p.stock > 0)
          .sort(
            (a, b) =>
              similarity(product, b) - similarity(product, a) || popular(a, b),
          )
          .slice(0, 4);
        const [ranking, coPurchaseIds] = await Promise.all([
          recommendations(ctx, store),
          ctx.db
            ? ctx.db
                .rpc("get_co_purchases", { p_product: product.id })
                .then((result) =>
                  rows<{ product_id: string }[]>(result).map(
                    (entry) => entry.product_id,
                  ),
                )
            : coPurchases(product, store.products, demo.orders).map(
                (entry) => entry.id,
              ),
        ]);
        const recommended = ranking
          .filter((entry) => entry.product.id !== product.id)
          .slice(0, 4);
        const productsById = new Map(
          store.products.map((entry) => [entry.id, entry]),
        );
        const alsoBought = coPurchaseIds.flatMap((id) => {
          const entry = productsById.get(id);
          return entry?.stock ? [entry] : [];
        });
        return answer({ product, similar, recommended, alsoBought });
      }
      case "recommendations":
        return answer(await recommendations(ctx, await catalog(ctx)));
      case "interests": {
        let saved = guestInterests(ctx);
        if (ctx.user) {
          const userId = ctx.user.id;
          const stored = ctx.db
            ? rows<{ category_id: string }[]>(
                await ctx.db.from("interests").select("category_id"),
              )
            : demo.interests.filter((i) => i.user_id === userId);
          saved = [...new Set([...saved, ...stored.map((i) => i.category_id)])];
        }
        return answer({ saved, categories: (await catalog(ctx)).categories });
      }
      case "orders": {
        const user = hasRole(ctx, "cliente");
        return answer(await ordersFor(ctx, "user_id", user.id));
      }
      case "seller": {
        const seller = await shopFor(ctx);
        const store = ctx.db ? null : demoCatalog(true);
        const [products, categories, orders] = await Promise.all([
          ctx.db
            ? ctx.db
                .from("products")
                .select("*, category:categories(*)")
                .eq("seller_id", seller.id)
                .order("name")
                .then((result) => rows<Product[]>(result))
            : store!.products.filter((p) => p.seller_id === seller.id),
          ctx.db
            ? ctx.db
                .from("categories")
                .select()
                .order("id")
                .then((result) => rows(result))
            : store!.categories,
          ordersFor(ctx, "seller_id", seller.id),
        ]);
        return answer({ seller, products, categories, orders });
      }
      case "admin": {
        hasRole(ctx, "admin");
        if (!ctx.db)
          return answer(analytics(demo.events, demo.orders, demo.sellers));
        const db = ctx.db;
        const cutoff = new Date(Date.now() - 30 * 86400000).toISOString();
        const all = async <T>(
          load: (
            start: number,
            end: number,
          ) => PromiseLike<{
            data: unknown;
            error: { message: string } | null;
          }>,
        ) => {
          const result: T[] = [];
          for (let from = 0; ; from += 500) {
            const page = rows<T[]>(await load(from, from + 499));
            result.push(...page);
            if (page.length < 500) return result;
          }
        };
        const [events, orders, sellers] = await Promise.all([
          all<Event>((from, to) =>
            db
              .from("events")
              .select("id,session_id,kind,created_at")
              .gte("created_at", cutoff)
              .order("id")
              .range(from, to),
          ),
          all<Order>((from, to) =>
            db
              .from("orders")
              .select(
                "id,user_id,seller_id,subtotal,total,commission,created_at",
              )
              .order("id")
              .range(from, to),
          ),
          all<Pick<Seller, "id" | "origen">>((from, to) =>
            db.from("sellers").select("id,origen").order("id").range(from, to),
          ),
        ]);
        return answer(analytics(events, orders, sellers));
      }
      default:
        return answer({ error: "Ruta desconocida." }, 404);
    }
  });
}

export async function POST(
  request: Request,
  options: { params: Promise<{ path?: string[] }> },
) {
  return handle(async () => {
    const origin = request.headers.get("origin");
    if (origin && new URL(origin).host !== new URL(request.url).host)
      fail(403, "Origen inválido.");
    const [section, action] = await route(request, options);
    const ctx = await context(request);
    if (section === "seller" && action === "media") {
      await shopFor(ctx);
      const form = await request.formData();
      const file = form.get("image");
      if (
        !(file instanceof File) ||
        !["image/jpeg", "image/png", "image/webp", "image/avif"].includes(
          file.type,
        ) ||
        file.size < 1 ||
        file.size > 3 * 1024 * 1024
      ) {
        throw new HttpError(
          400,
          "Sube una foto JPG, PNG, WebP o AVIF de hasta 3 MB.",
        );
      }
      const bytes = Buffer.from(await file.arrayBuffer());
      const kind = file.type.split("/")[1];
      const validMagic =
        kind === "jpeg"
          ? bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))
          : kind === "png"
            ? bytes
                .subarray(0, 8)
                .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
            : kind === "webp"
              ? bytes.toString("ascii", 0, 4) === "RIFF" &&
                bytes.toString("ascii", 8, 12) === "WEBP"
              : bytes.toString("ascii", 4, 12) === "ftypavif" ||
                bytes.toString("ascii", 4, 12) === "ftypavis";
      if (!validMagic)
        fail(
          400,
          "El contenido del archivo no corresponde al formato indicado.",
        );
      if (!ctx.db)
        return answer({
          url: "data:" + file.type + ";base64," + bytes.toString("base64"),
        });
      const bucket = ctx.db.storage.from("product-media");
      const path = ctx.user!.id + "/" + randomUUID() + "." + kind;
      const { error } = await bucket.upload(path, bytes, {
        contentType: file.type,
        cacheControl: "86400",
      });
      if (error) throw Error(error.message);
      return answer({ url: bucket.getPublicUrl(path).data.publicUrl });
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
          if (ctx.db) await ctx.db.auth.signOut();
          else clearDemoAuth(ctx);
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
        if (action !== "signup" && action !== "login")
          fail(404, "Ruta desconocida.");
        const name = text(body.name, 100);
        if (action === "signup" && name.length < 2)
          fail(400, "Ingresa un nombre.");
        if (!ctx.db) {
          const profile =
            action === "signup"
              ? await registerDemo(name, email, password)
              : await authenticateDemo(email, password);
          if (!profile) {
            if (action === "signup")
              throw new HttpError(409, "Ya existe una cuenta con ese correo.");
            throw new HttpError(401, "Correo o contraseña incorrectos.");
          }
          setDemoAuth(ctx, profile.id);
          return answer({ role: profile.role });
        }
        if (action === "signup") {
          const { data, error } = await ctx.db.auth.signUp({
            email,
            password,
            options: { data: { name } },
          });
          if (error)
            fail(400, "No pudimos registrar ese correo. Revisa tus datos.");
          return answer({ role: "cliente", confirmation: !data.session });
        }
        const { data, error } = await ctx.db.auth.signInWithPassword({
          email,
          password,
        });
        if (error)
          fail(
            401,
            "Correo o contraseña incorrectos. Confirma tu correo si te registraste recién.",
          );
        const profile = rows<{ role: Role } | null>(
          await ctx.db
            .from("profiles")
            .select("role")
            .eq("id", data.user!.id)
            .maybeSingle(),
        );
        return answer({ role: profile?.role ?? "cliente" });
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
          await track(
            ctx,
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
        const allowed = (await catalog(ctx)).categories;
        if (ids.some((id) => !allowed.some((cat) => cat.id === id)))
          fail(400, "Categoría inválida.");
        if (ctx.user && ctx.db)
          rows(await ctx.db.rpc("save_interests", { p_categories: ids }));
        else if (ctx.user) {
          const user = ctx.user;
          demo.interests = [
            ...demo.interests.filter((i) => i.user_id !== user.id),
            ...ids.map((category_id) => ({ user_id: user.id, category_id })),
          ];
        }
        setGuestInterests(ctx, ctx.user ? [] : ids);
        return answer({ ok: true });
      }
      case "assistant": {
        const message = text(body.message, 350);
        if (message.length < 3) fail(400, "Cuéntanos qué estás buscando.");
        limitAI(ctx);
        return answer(
          await shoppingAnswer(message, (await catalog(ctx)).products),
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
        if (ctx.db) {
          const { error } = await ctx.db.rpc("rate_product", {
            p_product: product,
            p_rating: rating,
          });
          if (error) fail(403, "Solo puedes valorar piezas que compraste.");
        } else {
          if (
            !demo.orders.some(
              (o) =>
                o.user_id === user.id &&
                o.items.some((item) => item.product_id === product),
            )
          )
            fail(403, "Solo puedes valorar piezas que compraste.");
          const previous = demo.reviews.find(
            (r) => r.user_id === user.id && r.product_id === product,
          );
          const review = {
            user_id: user.id,
            product_id: product,
            rating,
            created_at: new Date().toISOString(),
          };
          if (previous) Object.assign(previous, review);
          else demo.reviews.push(review);
        }
        return answer({ ok: true });
      }
      case "checkout": {
        const user = hasRole(ctx, "cliente");
        const input = body as unknown as Checkout;
        const validIds =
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
        if (
          !validIds ||
          new Set(input.items.map((i) => i.product_id)).size !==
            input.items.length ||
          typeof input.request_id !== "string" ||
          !uuidPattern.test(input.request_id) ||
          !["pickup", "shipping"].includes(input.delivery) ||
          (input.delivery === "shipping" &&
            (typeof input.address !== "string" ||
              input.address.trim().length < 8 ||
              input.address.length > 250))
        ) {
          fail(400, "Revisa tu carrito y los datos de entrega.");
        }
        if (input.payment === "declined")
          fail(402, "Pago simulado rechazado. Puedes volver a intentar.");
        if (input.payment !== "approved")
          fail(400, "Selecciona el pago de prueba.");
        if (!ctx.db) {
          try {
            return answer(demoCheckout(user, ctx.session, input), 201);
          } catch (error) {
            return answer({ error: (error as Error).message }, 409);
          }
        }
        const result = await ctx.db.rpc("checkout_orders", {
          p_session: ctx.session,
          p_request: input.request_id,
          p_delivery: input.delivery,
          p_address: input.address ?? null,
          p_items: input.items,
        });
        if (result.error) {
          if (result.error.code === "P0001") fail(409, result.error.message);
          throw Error(result.error.message);
        }
        return answer(
          rows<Order[]>(
            await ctx.db
              .from("orders")
              .select(orderSelect)
              .in("id", result.data as string[]),
          ),
          201,
        );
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
          if (ctx.db) {
            const { error } = await ctx.db.rpc("set_order_status", {
              p_order: id,
              p_status: status,
            });
            if (error) fail(409, "El pedido no admite ese cambio de estado.");
          } else {
            const order = demo.orders.find(
              (o) => o.id === id && o.seller_id === seller.id,
            );
            if (
              !order ||
              !(
                (order.status === "paid" && status === "preparing") ||
                (order.status === "preparing" && status === "completed")
              )
            ) {
              throw new HttpError(
                409,
                "El pedido no admite ese cambio de estado.",
              );
            }
            order.status = status as Order["status"];
          }
          return answer({ ok: true });
        }
        if (action !== "products") fail(404, "Ruta desconocida.");
        const id = text(body.id, 40);
        if (id && !uuidPattern.test(id)) fail(400, "Producto inválido.");
        if (body.archive === true && id) {
          if (ctx.db) {
            const archived = rows<{ id: string }[]>(
              await ctx.db
                .from("products")
                .update({ active: false })
                .eq("id", id)
                .eq("seller_id", seller.id)
                .select("id"),
            );
            if (!archived.length) fail(404, "Producto no encontrado.");
          } else {
            const p = demo.products.find(
              (row) => row.id === id && row.seller_id === seller.id,
            );
            if (!p) throw new HttpError(404, "Producto no encontrado.");
            p.active = false;
          }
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
          !safeImage(input.image, !ctx.db)
        )
          fail(
            400,
            "Completa los datos y revisa el precio, el stock y la imagen.",
          );
        if (
          !(await catalog(ctx)).categories.some(
            (c) => c.id === input.category_id,
          )
        )
          fail(400, "Categoría inválida.");
        if (ctx.db) {
          const db = ctx.db;
          if (id) {
            const stockBaseline = body.expected_stock;
            const stockChanged =
              typeof stockBaseline !== "number" ||
              input.stock !== stockBaseline;
            const { stock, ...fields } = input;
            let update = db
              .from("products")
              .update(stockChanged ? { ...fields, stock } : fields)
              .eq("id", id)
              .eq("seller_id", seller.id);
            if (stockChanged && typeof stockBaseline === "number")
              update = update.eq("stock", stockBaseline);
            const updated = rows<{ id: string }[]>(await update.select("id"));
            if (!updated.length)
              fail(
                409,
                "El producto o su stock cambiaron. Actualiza la página y vuelve a intentarlo.",
              );
          } else
            rows(
              await db.from("products").insert({
                ...input,
                seller_id: seller.id,
                slug:
                  (slugify(input.name) || "pieza") +
                  "-" +
                  randomUUID().slice(0, 8),
              }),
            );
        } else if (id) {
          const p = demo.products.find(
            (row) => row.id === id && row.seller_id === seller.id,
          );
          if (!p) throw new HttpError(404, "Producto no encontrado.");
          const stockBaseline = body.expected_stock;
          const stockChanged =
            typeof stockBaseline !== "number" || input.stock !== stockBaseline;
          if (
            stockChanged &&
            typeof stockBaseline === "number" &&
            p.stock !== stockBaseline
          )
            fail(
              409,
              "El stock cambió. Actualiza la página y vuelve a intentarlo.",
            );
          if (p.active && p.price !== input.price)
            demo.priceHistory.push({
              product_id: id,
              price: p.price,
              changed_at: new Date().toISOString(),
            });
          Object.assign(p, input, {
            stock: stockChanged ? input.stock : p.stock,
          });
        } else {
          const newId = randomUUID();
          demo.products.push({
            ...input,
            id: newId,
            seller_id: seller.id,
            slug: (slugify(input.name) || "pieza") + "-" + newId.slice(0, 8),
            reference_price: null,
            model_url: null,
            images: [],
          });
        }
        return answer({ ok: true });
      }
      default:
        return answer({ error: "Ruta desconocida." }, 404);
    }
  });
}
