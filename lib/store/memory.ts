// Adaptador en memoria de la Tienda: modo demo (sin Supabase) y pruebas.
import {
  createHmac,
  randomBytes,
  randomUUID,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import data from "@/data/demo.json";
import { analytics, coPurchases, recommend, within } from "../algorithms";
import {
  canReview,
  canTransition,
  MESSAGES,
  orderTotals,
  splitBySeller,
} from "../comercio";
import { AppError } from "../errors";
import type {
  Category,
  Event,
  Interaction,
  Order,
  Product,
  Profile,
  Seller,
} from "../types";
import { bundledImage, slugify, type CookieJar, type Store } from "./types";

export const demoPassword = "AraucaniaDemo26!";
const demoEmails = new Set([
  "cliente@vitrina.example",
  "vendedor@vitrina.example",
  "admin@vitrina.example",
]);
const AUTH_COOKIE = "va-demo-auth";
const derivePassword = promisify(scrypt);
const baseDate = Date.UTC(2026, 0, 1);
const DAY = 86_400_000;

type SeedProduct = Omit<
  Product,
  | "seller"
  | "category"
  | "weekly_buyers"
  | "recent_sales"
  | "recent_rating"
  | "rating_count"
>;
const seed = data as unknown as {
  products: SeedProduct[];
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

/** Estado inicial desde data/demo.json, con fechas movidas a "ahora". */
export function createMemoryState(now = Date.now()) {
  const shift = (date: string) =>
    new Date(
      now - DAY / 24 - (baseDate - Date.parse(date)) * 0.98,
    ).toISOString();
  const recent = <T extends { created_at: string }>(rows: T[]) =>
    rows.map((r) => ({ ...r, created_at: shift(r.created_at) }));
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
      changed_at: shift(row.changed_at),
    })),
  };
}
export type MemoryState = ReturnType<typeof createMemoryState>;

const publicSeller = ({ user_id: _userId, ...seller }: Seller): Seller =>
  seller;

/** Catálogo con estadísticas calculadas, igual que la vista catalog_products. */
export function memoryCatalog(state: MemoryState, includeInactive = false) {
  const set = state.products.filter((p) => includeInactive || p.active);
  const publicSellers = state.sellers.map(publicSeller);
  const stats = new Map<
    string,
    { buyers: Set<string>; units: number; ratings: number[] }
  >();
  const entry = (id: string) => {
    const current = stats.get(id) ?? {
      buyers: new Set<string>(),
      units: 0,
      ratings: [],
    };
    stats.set(id, current);
    return current;
  };
  for (const o of state.orders.filter((o) => within(o.created_at, 30))) {
    for (const item of o.items) {
      const p = entry(item.product_id);
      p.units += item.quantity;
      if (within(o.created_at, 7)) p.buyers.add(o.user_id);
    }
  }
  for (const r of state.reviews.filter((r) => within(r.created_at, 30)))
    entry(r.product_id).ratings.push(r.rating);
  const products: Product[] = set.map((p) => {
    const { buyers, units, ratings } = entry(p.id);
    const previous = state.priceHistory
      .filter((h) => h.product_id === p.id && within(h.changed_at, 30))
      .at(-1);
    return {
      ...p,
      reference_price:
        previous && previous.price > p.price ? previous.price : null,
      seller: publicSellers.find((s) => s.id === p.seller_id)!,
      category: state.categories.find((c) => c.id === p.category_id)!,
      images: [...new Set([p.image, ...p.images])],
      weekly_buyers: buyers.size,
      recent_sales: units,
      recent_rating:
        ratings.reduce((sum, r) => sum + r, 0) / (ratings.length || 1),
      rating_count: ratings.length,
    };
  });
  return { products, sellers: publicSellers, categories: state.categories };
}

export function memoryStore(
  state: MemoryState,
  jar: CookieJar,
  secret = state.sessionSecret,
  cookieOptions: Record<string, unknown> = {},
): Store {
  const sign = (id: string) =>
    createHmac("sha256", secret).update(id).digest("hex");
  const sorted = (orders: Order[]) =>
    [...orders].sort((a, b) => b.created_at.localeCompare(a.created_at));

  function record(event: Event) {
    const duplicate = state.events.some(
      (e) =>
        e.session_id === event.session_id &&
        e.product_id === event.product_id &&
        e.kind === event.kind &&
        Date.parse(e.created_at) > Date.now() - 20000,
    );
    if (duplicate) return;
    state.events.push(event);
    if (
      event.user_id &&
      event.product_id &&
      (event.kind === "view" ||
        event.kind === "add_to_cart" ||
        event.kind === "purchase")
    ) {
      state.interactions.push({
        user_id: event.user_id,
        product_id: event.product_id,
        kind: event.kind,
        created_at: event.created_at,
      });
    }
  }
  const signIn = (profile: Profile) =>
    jar.set(AUTH_COOKIE, profile.id + "." + sign(profile.id), {
      ...cookieOptions,
      maxAge: 3600 * 24,
    });
  const ownProduct = (seller: Seller, id: string) => {
    const product = state.products.find(
      (row) => row.id === id && row.seller_id === seller.id,
    );
    if (!product) throw new AppError(404, MESSAGES.productNotFound);
    return product;
  };

  return {
    mode: "demo",

    async currentUser() {
      const [id, hash] = jar.get(AUTH_COOKIE)?.value.split(".") ?? [];
      if (
        !id ||
        !hash ||
        !/^[0-9a-f]{64}$/.test(hash) ||
        !timingSafeEqual(Buffer.from(hash), Buffer.from(sign(id)))
      )
        return null;
      const profile = state.profiles.find((p) => p.id === id);
      return profile ? { id, name: profile.name, role: profile.role } : null;
    },
    async login(email, password) {
      const profile = state.profiles.find((entry) => entry.email === email);
      if (!profile) return null;
      let valid = false;
      if (demoEmails.has(email)) valid = password === demoPassword;
      else {
        const credential = state.credentials.get(email);
        if (credential) {
          const hash = (await derivePassword(
            password,
            credential.salt,
            64,
          )) as Buffer;
          valid = timingSafeEqual(hash, credential.hash);
        }
      }
      if (!valid) return null;
      signIn(profile);
      return profile;
    },
    async signup(name, email, password) {
      const salt = randomBytes(16);
      const hash = (await derivePassword(password, salt, 64)) as Buffer;
      if (state.profiles.some((profile) => profile.email === email))
        return null;
      const profile = {
        id: randomUUID(),
        name,
        email,
        role: "cliente" as const,
      };
      state.credentials.set(email, { salt, hash });
      state.profiles.push(profile);
      signIn(profile);
      return { role: profile.role, confirmation: false };
    },
    async logout() {
      jar.delete(AUTH_COOKIE);
    },

    async catalog() {
      return memoryCatalog(state);
    },
    async sellers() {
      return state.sellers.map(publicSeller);
    },
    async categories() {
      return state.categories;
    },
    async recommendations(user, interests, _catalog) {
      const saved = user
        ? state.interests
            .filter((i) => i.user_id === user.id)
            .map((i) => i.category_id)
        : [];
      return recommend(
        memoryCatalog(state, true).products,
        state.interactions,
        user?.id,
        [...interests, ...saved],
      ).slice(0, 8);
    },
    async coPurchases(product, catalog) {
      return coPurchases(product, catalog.products, state.orders).map(
        (p) => p.id,
      );
    },
    isAllowedImage(url) {
      return (
        bundledImage(url) ||
        (/^data:image\/(jpeg|png|webp|avif);base64,[A-Za-z0-9+/=]+$/.test(
          url,
        ) &&
          url.length < 5_600_000)
      );
    },

    async savedInterests(user) {
      return state.interests
        .filter((i) => i.user_id === user.id)
        .map((i) => i.category_id);
    },
    async saveInterests(user, categoryIds) {
      state.interests = [
        ...state.interests.filter((i) => i.user_id !== user.id),
        ...categoryIds.map((category_id) => ({
          user_id: user.id,
          category_id,
        })),
      ];
    },
    async track(session, user, kind, productId) {
      if (
        productId &&
        !state.products.some((p) => p.id === productId && p.active)
      )
        return;
      record({
        session_id: session,
        user_id: user?.id ?? null,
        kind,
        product_id: productId,
        created_at: new Date().toISOString(),
      });
    },
    async checkout(user, session, input) {
      const key = user.id + ":" + input.request_id;
      const previous = state.requests.get(key);
      if (previous) return state.orders.filter((o) => previous.includes(o.id));
      const lines = input.items.map((line) => {
        const product = state.products.find(
          (p) => p.id === line.product_id && p.active,
        );
        if (!product || product.stock < line.quantity)
          throw new AppError(409, MESSAGES.stockChanged);
        if (product.price !== line.expected_price)
          throw new AppError(409, MESSAGES.priceChanged);
        return { product, quantity: line.quantity };
      });
      const created = new Date().toISOString();
      const orders: Order[] = splitBySeller(lines).map((group) => ({
        id: randomUUID(),
        user_id: user.id,
        seller_id: group.seller_id,
        session_id: session,
        request_id: input.request_id,
        delivery: input.delivery,
        shipping_address:
          input.delivery === "shipping" ? input.address!.trim() : null,
        ...orderTotals(group.subtotal, input.delivery),
        status: "paid",
        items: group.items,
        created_at: created,
      }));
      for (const { product, quantity } of lines) {
        product.stock -= quantity;
        record({
          session_id: session,
          user_id: user.id,
          product_id: product.id,
          kind: "purchase",
          created_at: created,
        });
      }
      state.orders.push(...orders);
      state.requests.set(
        key,
        orders.map((o) => o.id),
      );
      return orders;
    },
    async rate(user, productId, rating) {
      if (!canReview(state.orders, user.id, productId))
        throw new AppError(403, MESSAGES.reviewNeedsPurchase);
      const review = {
        user_id: user.id,
        product_id: productId,
        rating,
        created_at: new Date().toISOString(),
      };
      const previous = state.reviews.find(
        (r) => r.user_id === user.id && r.product_id === productId,
      );
      if (previous) Object.assign(previous, review);
      else state.reviews.push(review);
    },
    async ordersOf(filter) {
      return sorted(
        state.orders.filter((o) =>
          "user_id" in filter
            ? o.user_id === filter.user_id
            : o.seller_id === filter.seller_id,
        ),
      );
    },

    async sellerOf(user) {
      const seller = state.sellers.find((s) => s.user_id === user.id);
      return seller ? publicSeller(seller) : null;
    },
    async sellerWorkspace(seller) {
      const all = memoryCatalog(state, true);
      return {
        products: all.products.filter((p) => p.seller_id === seller.id),
        categories: all.categories,
      };
    },
    async setOrderStatus(seller, orderId, status) {
      const order = state.orders.find(
        (o) => o.id === orderId && o.seller_id === seller.id,
      );
      if (!order || !canTransition(order.status, status))
        throw new AppError(409, MESSAGES.badTransition);
      order.status = status;
    },
    async archiveProduct(seller, productId) {
      ownProduct(seller, productId).active = false;
    },
    async saveProduct(seller, { id, input, expectedStock }) {
      if (!id) {
        const newId = randomUUID();
        state.products.push({
          ...input,
          id: newId,
          seller_id: seller.id,
          slug: slugify(input.name) + "-" + newId.slice(0, 8),
          reference_price: null,
          model_url: null,
          images: [input.image],
        });
        return;
      }
      const product = ownProduct(seller, id);
      const stockChanged =
        expectedStock === undefined || input.stock !== expectedStock;
      if (
        stockChanged &&
        expectedStock !== undefined &&
        product.stock !== expectedStock
      )
        throw new AppError(409, MESSAGES.productConflict);
      // En Supabase lo hace el trigger record_previous_price.
      if (product.active && product.price !== input.price)
        state.priceHistory.push({
          product_id: id,
          price: product.price,
          changed_at: new Date().toISOString(),
        });
      const nextImages = [
        input.image,
        ...product.images.slice(1).filter((url) => url !== input.image),
      ];
      Object.assign(product, input, {
        stock: stockChanged ? input.stock : product.stock,
        images: nextImages,
      });
    },
    async uploadMedia(_user, bytes, mime) {
      return "data:" + mime + ";base64," + bytes.toString("base64");
    },

    async admin(days = 30) {
      return analytics(
        state.events,
        state.orders,
        state.sellers,
        Date.now(),
        days,
      );
    },
  };
}
