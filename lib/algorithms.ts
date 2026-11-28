import type {
  Event,
  Interaction,
  Order,
  Product,
  Recommendation,
} from "./types";

const DAY = 86_400_000;
export const within = (date: string, days: number) =>
  Date.parse(date) >= Date.now() - days * DAY;
export function similarity(a: Product, b: Product) {
  return (
    (a.category_id === b.category_id ? 0.5 : 0) +
    (a.material.toLowerCase() === b.material.toLowerCase() ? 0.3 : 0) +
    0.2 * (1 - Math.abs(a.price - b.price) / Math.max(a.price, b.price))
  );
}

export function coPurchases(
  product: Product,
  candidates: Product[],
  orders: Order[],
) {
  const recent = orders.filter((order) => within(order.created_at, 90));
  const buyers = new Set(
    recent
      .filter((order) =>
        order.items.some((item) => item.product_id === product.id),
      )
      .map((order) => order.user_id),
  );
  const matches = new Map<string, Set<string>>();
  for (const order of recent.filter((entry) => buyers.has(entry.user_id))) {
    for (const { product_id } of order.items) {
      const customers = matches.get(product_id) ?? new Set<string>();
      customers.add(order.user_id);
      matches.set(product_id, customers);
    }
  }
  return candidates
    .filter((candidate) => candidate.id !== product.id && candidate.stock > 0)
    .map((candidate) => ({
      product: candidate,
      count: matches.get(candidate.id)?.size ?? 0,
    }))
    .filter(({ count }) => count >= 2)
    .sort(
      (a, b) => b.count - a.count || a.product.id.localeCompare(b.product.id),
    )
    .slice(0, 4)
    .map(({ product: candidate }) => candidate);
}
export function recommend(
  products: Product[],
  interactions: Interaction[],
  userId: string | undefined,
  interests: string[],
): Recommendation[] {
  const all = new Map(products.map((p) => [p.id, p]));
  const eligible = products.filter((p) => p.active && p.stock > 0);
  const maxSales = Math.max(1, ...eligible.map((p) => p.recent_sales));
  const vectors = new Map<string, Map<string, number>>();
  const history = new Map<string, number>();
  const weights = { view: 1, add_to_cart: 3, purchase: 5 };
  for (const it of interactions.filter((i) => within(i.created_at, 90))) {
    const vector = vectors.get(it.user_id) ?? new Map();
    vector.set(
      it.product_id,
      (vector.get(it.product_id) ?? 0) + weights[it.kind],
    );
    vectors.set(it.user_id, vector);
    if (it.user_id === userId && it.kind !== "add_to_cart") {
      history.set(
        it.product_id,
        Math.max(
          history.get(it.product_id) ?? 0,
          it.kind === "purchase" ? 1 : 0.85,
        ),
      );
    }
  }
  const norm = (vector: Map<string, number>) => Math.hypot(...vector.values());
  const own = userId ? vectors.get(userId) : undefined;
  const neighbors = own
    ? [...vectors]
        .filter(([id]) => id !== userId)
        .map(([id, vector]) => ({
          id,
          vector,
          max: Math.max(...vector.values()),
          cosine: Math.min(
            1,
            [...own].reduce(
              (sum, [id, w]) => sum + w * (vector.get(id) ?? 0),
              0,
            ) /
              (norm(own) * norm(vector)),
          ),
        }))
        .filter((n) => n.cosine > 0)
        .sort((a, b) => b.cosine - a.cosine || a.id.localeCompare(b.id))
        .slice(0, 8)
    : [];
  const denominator = neighbors.reduce((sum, n) => sum + n.cosine, 0) || 1;
  return eligible
    .map((product) => {
      let content = interests.includes(product.category_id) ? 0.65 : 0;
      for (const [id, strength] of history) {
        const seen = all.get(id);
        if (seen)
          content = Math.max(content, similarity(product, seen) * strength);
      }
      const collaborative =
        neighbors.reduce(
          (sum, n) =>
            sum + (n.cosine * (n.vector.get(product.id) ?? 0)) / n.max,
          0,
        ) / denominator;
      const popularity =
        (0.7 * product.recent_sales) / maxSales +
        (0.3 * product.recent_rating) / 5;
      return {
        product,
        scores: {
          content,
          collaborative,
          popularity,
          total: 0.5 * content + 0.3 * collaborative + 0.2 * popularity,
        },
      };
    })
    .sort(
      (a, b) =>
        b.scores.total - a.scores.total ||
        b.scores.popularity - a.scores.popularity ||
        a.product.id.localeCompare(b.product.id),
    );
}

export function analytics(
  events: Event[],
  orders: Order[],
  sellers: { id: string; origen: string }[],
) {
  const historical = sellers.filter(
    (seller) => seller.origen === "ex_locatario_mercado",
  );
  const sellersWithSales = new Set(orders.map((order) => order.seller_id));
  const recent = events.filter((e) => within(e.created_at, 30));
  const sales = orders.filter((o) => within(o.created_at, 30));
  const sets = (kind: Event["kind"]) =>
    new Set(recent.filter((e) => e.kind === kind).map((e) => e.session_id));
  const sessions = new Set([
    ...sets("visit"),
    ...sets("view"),
    ...sets("add_to_cart"),
    ...sets("purchase"),
  ]);
  const carts = sets("add_to_cart");
  const purchases = sets("purchase");
  const impressions = recent.filter((e) => e.kind === "rec_impression").length;
  const clicks = recent.filter((e) => e.kind === "rec_click").length;
  const total = sales.reduce((sum, o) => sum + o.total, 0);
  const commission = orders.reduce((sum, o) => sum + o.commission, 0);
  const daily = Array.from({ length: 14 }, (_, i) => {
    const date = new Date(Date.now() - (13 - i) * DAY);
    const day = dayFormat.format(date);
    const matching = sales.filter(
      (o) => dayFormat.format(new Date(o.created_at)) === day,
    );
    return {
      date: labelFormat.format(date),
      orders: matching.length,
      sales: matching.reduce((sum, o) => sum + o.total, 0),
    };
  });
  return {
    sessions: sessions.size,
    purchases: purchases.size,
    carts: carts.size,
    impressions,
    clicks,
    conversion: sessions.size ? purchases.size / sessions.size : 0,
    abandonment: carts.size
      ? [...carts].filter((id) => !purchases.has(id)).length / carts.size
      : 0,
    ctr: impressions ? clicks / impressions : 0,
    ticket: sales.length ? Math.round(total / sales.length) : 0,
    commission,
    daily,
    segments: rfm(orders),
    reactivated: historical.filter((seller) => sellersWithSales.has(seller.id))
      .length,
    historicalSellers: historical.length,
  };
}

const dayFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Santiago",
  dateStyle: "short",
});
const labelFormat = new Intl.DateTimeFormat("es-CL", {
  timeZone: "America/Santiago",
  day: "numeric",
  month: "short",
});

function rfm(orders: Order[]) {
  const byUser = new Map<string, [number, number, number]>();
  for (const o of orders.filter((o) => within(o.created_at, 90))) {
    const age = Math.max(
      0,
      Math.floor((Date.now() - Date.parse(o.created_at)) / DAY),
    );
    const [r, f, m] = byUser.get(o.user_id) ?? [age, 0, 0];
    byUser.set(o.user_id, [Math.min(r, age), f + 1, m + o.subtotal]);
  }
  const points = [...byUser.values()];
  if (!points.length) return [];
  const columns = [0, 1, 2];
  const min = columns.map((i) => Math.min(...points.map((p) => p[i])));
  const max = columns.map((i) => Math.max(...points.map((p) => p[i])));
  const normalized = points.map((p) =>
    columns.map((i) => (p[i] - min[i]) / (max[i] - min[i] || 1)),
  );
  const distance = (a: number[], b: number[]) =>
    columns.reduce((sum, i) => sum + (a[i] - b[i]) ** 2, 0);
  const centers = [normalized[0]];
  while (centers.length < Math.min(3, points.length)) {
    const candidate = [...normalized].sort(
      (a, b) =>
        Math.min(...centers.map((c) => distance(b, c))) -
        Math.min(...centers.map((c) => distance(a, c))),
    )[0];
    if (centers.some((c) => distance(c, candidate) === 0)) break;
    centers.push(candidate);
  }
  let buckets: number[][] = [];
  for (let iteration = 0; iteration < 30; iteration++) {
    buckets = centers.map(() => []);
    normalized.forEach((p, i) => {
      const distances = centers.map((c) => distance(p, c));
      buckets[distances.indexOf(Math.min(...distances))].push(i);
    });
    const next = buckets.map((bucket, i) =>
      bucket.length
        ? columns.map(
            (d) =>
              bucket.reduce((sum, j) => sum + normalized[j][d], 0) /
              bucket.length,
          )
        : centers[i],
    );
    if (next.every((c, i) => distance(c, centers[i]) < 1e-10)) break;
    next.forEach((c, i) => {
      centers[i] = c;
    });
  }
  const names = [
    "Mayor valor relativo",
    "Valor intermedio",
    "Menor valor relativo",
  ];
  return buckets
    .filter((b) => b.length)
    .map((bucket) => {
      const mean = columns.map(
        (d) => bucket.reduce((sum, i) => sum + points[i][d], 0) / bucket.length,
      );
      const score =
        bucket.reduce(
          (sum, i) =>
            sum + 1 - normalized[i][0] + normalized[i][1] + normalized[i][2],
          0,
        ) / bucket.length;
      return {
        customers: bucket.length,
        recency: Math.round(mean[0]),
        frequency: Math.round(mean[1] * 10) / 10,
        monetary: Math.round(mean[2]),
        score,
      };
    })
    .sort((a, b) => b.score - a.score)
    .map(({ score: _score, ...segment }, i) => ({
      ...segment,
      name: names[i],
    }));
}
export type Analytics = ReturnType<typeof analytics>;
