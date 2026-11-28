import {
  createHmac,
  randomBytes,
  randomUUID,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import data from "@/data/demo.json";
import { within } from "./algorithms";
import {
  SHIPPING_FEE,
  SHIPPING_THRESHOLD,
  type Category,
  type Checkout,
  type Event,
  type Interaction,
  type Order,
  type Product,
  type Profile,
  type Seller,
} from "./types";

export const demoPassword = "AraucaniaDemo26!";
const demoEmails = new Set([
  "cliente@vitrina.example",
  "vendedor@vitrina.example",
  "admin@vitrina.example",
]);
const derivePassword = promisify(scrypt);
const baseDate = Date.UTC(2026, 0, 1);
const DAY = 86_400_000;
const recentDate = (date: string) =>
  new Date(
    Date.now() - DAY / 24 - (baseDate - Date.parse(date)) * 0.98,
  ).toISOString();
const seed = data as unknown as {
  products: Omit<
    Product,
    | "seller"
    | "category"
    | "weekly_buyers"
    | "recent_sales"
    | "recent_rating"
    | "rating_count"
  >[];
  profiles: (Profile & { email: string })[];
  orders: Order[];
  events: Event[];
  interactions: Interaction[];
  interests: { user_id: string; category_id: string }[];
  reviews: {
    user_id: string;
    product_id: string;
    rating: number;
    created_at: string;
  }[];
  priceHistory: { product_id: string; price: number; changed_at: string }[];
  categories: Category[];
  sellers: Seller[];
};

function initial() {
  const recent = <T extends { created_at: string }>(rows: T[]) =>
    rows.map((r) => ({ ...r, created_at: recentDate(r.created_at) }));
  return {
    products: structuredClone(seed.products),
    profiles: [...seed.profiles],
    credentials: new Map<string, { salt: Buffer; hash: Buffer }>(),
    sessionSecret: randomBytes(32).toString("hex"),
    sellers: seed.sellers,
    categories: seed.categories,
    orders: recent(seed.orders),
    events: recent(seed.events),
    interactions: recent(seed.interactions),
    reviews: recent(seed.reviews),
    interests: structuredClone(seed.interests),
    requests: new Map<string, string[]>(),
    priceHistory: seed.priceHistory.map((row) => ({
      ...row,
      changed_at: recentDate(row.changed_at),
    })),
  };
}

const runtime = globalThis as typeof globalThis & {
  vitrinaData?: ReturnType<typeof initial>;
};
export const demo = (runtime.vitrinaData ??= initial());
const key = process.env.DEMO_SESSION_SECRET || demo.sessionSecret;
const signature = (id: string) =>
  createHmac("sha256", key).update(id).digest("hex");
export const signDemo = (id: string) => id + "." + signature(id);
export function demoIdentity(cookie?: string) {
  const [id, hash] = cookie?.split(".") ?? [];
  if (
    !id ||
    !hash ||
    !/^[0-9a-f]{64}$/.test(hash) ||
    !timingSafeEqual(Buffer.from(hash), Buffer.from(signature(id)))
  )
    return null;
  const profile = demo.profiles.find((p) => p.id === id);
  return profile ? { id, name: profile.name, role: profile.role } : null;
}

export async function registerDemo(
  name: string,
  email: string,
  password: string,
) {
  const salt = randomBytes(16);
  const hash = (await derivePassword(password, salt, 64)) as Buffer;
  if (demo.profiles.some((profile) => profile.email === email)) return null;
  const profile = { id: randomUUID(), name, email, role: "cliente" as const };
  demo.credentials.set(email, { salt, hash });
  demo.profiles.push(profile);
  return profile;
}

export async function authenticateDemo(email: string, password: string) {
  const profile = demo.profiles.find((entry) => entry.email === email);
  if (!profile) return null;
  if (demoEmails.has(email)) return password === demoPassword ? profile : null;
  const credential = demo.credentials.get(email);
  if (!credential) return null;
  const hash = (await derivePassword(password, credential.salt, 64)) as Buffer;
  return timingSafeEqual(hash, credential.hash) ? profile : null;
}

export function demoCatalog(includeInactive = false) {
  const set = demo.products.filter((p) => includeInactive || p.active);
  const stats = new Map<
    string,
    { buyers: Set<string>; units: number; ratings: number[] }
  >();
  function entry(id: string) {
    const current = stats.get(id) ?? {
      buyers: new Set<string>(),
      units: 0,
      ratings: [],
    };
    stats.set(id, current);
    return current;
  }
  for (const o of demo.orders.filter((o) => within(o.created_at, 30))) {
    for (const item of o.items) {
      const p = entry(item.product_id);
      p.units += item.quantity;
      if (within(o.created_at, 7)) p.buyers.add(o.user_id);
    }
  }
  for (const r of demo.reviews.filter((r) => within(r.created_at, 30)))
    entry(r.product_id).ratings.push(r.rating);
  const products: Product[] = set.map((p) => {
    const { buyers, units, ratings } = entry(p.id);
    const previous = demo.priceHistory
      .filter((h) => h.product_id === p.id && within(h.changed_at, 30))
      .at(-1);
    return {
      ...p,
      reference_price:
        previous && previous.price > p.price ? previous.price : null,
      seller: demo.sellers.find((s) => s.id === p.seller_id)!,
      category: demo.categories.find((c) => c.id === p.category_id)!,
      images: [...new Set([p.image, ...p.images])],
      weekly_buyers: buyers.size,
      recent_sales: units,
      recent_rating:
        ratings.reduce((sum, r) => sum + r, 0) / (ratings.length || 1),
      rating_count: ratings.length,
    };
  });
  return { products, sellers: demo.sellers, categories: demo.categories };
}

export function demoTrack(event: Event) {
  if (
    demo.events.some(
      (e) =>
        e.session_id === event.session_id &&
        e.product_id === event.product_id &&
        e.kind === event.kind &&
        Date.parse(e.created_at) > Date.now() - 20000,
    )
  )
    return;
  demo.events.push(event);
  if (
    event.user_id &&
    event.product_id &&
    (event.kind === "view" ||
      event.kind === "add_to_cart" ||
      event.kind === "purchase")
  ) {
    demo.interactions.push({
      user_id: event.user_id,
      product_id: event.product_id,
      kind: event.kind,
      created_at: event.created_at,
    });
  }
}

export function demoCheckout(user: Profile, session: string, input: Checkout) {
  const key = user.id + ":" + input.request_id;
  const previous = demo.requests.get(key);
  if (previous) return demo.orders.filter((o) => previous.includes(o.id));
  const entries = input.items.map((line) => {
    const product = demo.products.find(
      (p) => p.id === line.product_id && p.active,
    );
    if (!product || product.stock < line.quantity)
      throw Error("El stock cambió. Revisa las cantidades de tu carrito");
    if (product.price !== line.expected_price)
      throw Error(
        "El precio cambió. Actualiza el carrito para confirmar el total",
      );
    return { product, quantity: line.quantity };
  });
  const ids = [...new Set(entries.map((line) => line.product.seller_id))];
  const created = new Date().toISOString();
  const orders: Order[] = ids.map((seller_id) => {
    const items = entries
      .filter((line) => line.product.seller_id === seller_id)
      .map(({ product, quantity }) => ({
        product_id: product.id,
        name: product.name,
        unit_price: product.price,
        quantity,
      }));
    const subtotal = items.reduce(
      (sum, it) => sum + it.quantity * it.unit_price,
      0,
    );
    const shipping_fee =
      input.delivery === "shipping" && subtotal < SHIPPING_THRESHOLD
        ? SHIPPING_FEE
        : 0;
    return {
      id: randomUUID(),
      user_id: user.id,
      seller_id,
      session_id: session,
      delivery: input.delivery,
      shipping_address:
        input.delivery === "shipping" ? input.address!.trim() : null,
      subtotal,
      shipping_fee,
      total: subtotal + shipping_fee,
      commission: Math.floor(subtotal / 10),
      status: "paid",
      items,
      created_at: created,
    };
  });
  for (const { product, quantity } of entries) {
    product.stock -= quantity;
    demoTrack({
      session_id: session,
      user_id: user.id,
      product_id: product.id,
      kind: "purchase",
      created_at: created,
    });
  }
  demo.orders.push(...orders);
  demo.requests.set(
    key,
    orders.map((o) => o.id),
  );
  return orders;
}
