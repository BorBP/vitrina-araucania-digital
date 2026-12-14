import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { coPurchases, recommend, RECOMMENDER } from "@/lib/algorithms";
import type { Interaction, Order, Product } from "@/lib/types";

const NOW = Date.UTC(2026, 11, 1, 12);
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString();

const piece = (
  id: string,
  category_id: string,
  material: string,
  price: number,
  extra: Partial<Product> = {},
) =>
  ({
    id,
    category_id,
    material,
    price,
    stock: 5,
    active: true,
    recent_sales: 0,
    recent_rating: 0,
    ...extra,
  }) as Product;

const gorro = piece("gorro", "textil", "Lana", 14900);
const bufanda = piece("bufanda", "textil", "Lana", 18900);
const jarro = piece("jarro", "ceramica", "Greda", 26900, { recent_sales: 9 });
const aros = piece("aros", "plateria", "Plata", 39900);
const catalog = [gorro, bufanda, jarro, aros];

const seen = (
  user_id: string,
  product_id: string,
  kind: Interaction["kind"],
  days = 1,
): Interaction => ({ user_id, product_id, kind, created_at: daysAgo(days) });

describe("recomendador híbrido", () => {
  it("sin historial ni intereses, ordena por popularidad (arranque en frío)", () => {
    const ranking = recommend(catalog, [], undefined, [], NOW);
    expect(ranking[0].product.id).toBe("jarro");
    expect(ranking[0].scores.content).toBe(0);
  });

  it("quien miró un gorro de lana recibe primero la bufanda de lana", () => {
    const ranking = recommend(
      catalog,
      [seen("ana", "gorro", "view")],
      "ana",
      [],
      NOW,
    );
    // La pieza vista también puntúa (igual que en SQL); la pantalla la filtra.
    const others = ranking.filter((r) => r.product.id !== "gorro");
    expect(others[0].product.id).toBe("bufanda");
  });

  it("los intereses elegidos dan el bono de contenido", () => {
    const [top] = recommend(catalog, [], undefined, ["plateria"], NOW);
    expect(top.product.id).toBe("aros");
    expect(top.scores.content).toBe(RECOMMENDER.interestBonus);
  });

  it("KNN: sugiere lo que compraron usuarios parecidos", () => {
    const interactions = [
      seen("ana", "gorro", "purchase"),
      seen("beto", "gorro", "purchase"),
      seen("beto", "aros", "purchase"),
    ];
    const aros_ = recommend(catalog, interactions, "ana", [], NOW).find(
      (r) => r.product.id === "aros",
    )!;
    expect(aros_.scores.collaborative).toBeGreaterThan(0);
  });

  it("olvida interacciones fuera de la ventana de 90 días", () => {
    const old = [seen("ana", "gorro", "view", RECOMMENDER.windowDays + 1)];
    const ranking = recommend(catalog, old, "ana", [], NOW);
    expect(ranking.every((r) => r.scores.content === 0)).toBe(true);
  });

  it("el puntaje total es 0,5·contenido + 0,3·KNN + 0,2·popularidad", () => {
    for (const { scores } of recommend(
      catalog,
      [seen("ana", "gorro", "view")],
      "ana",
      [],
      NOW,
    ))
      expect(scores.total).toBeCloseTo(
        0.5 * scores.content +
          0.3 * scores.collaborative +
          0.2 * scores.popularity,
      );
  });
});

describe("también compraron", () => {
  const order = (user_id: string, ids: string[]): Order =>
    ({
      user_id,
      created_at: daysAgo(2),
      items: ids.map((product_id) => ({ product_id })),
    }) as Order;
  const orders = [
    order("ana", ["gorro", "bufanda"]),
    order("beto", ["gorro", "bufanda"]),
    order("caro", ["gorro", "aros"]),
  ];

  it("exige al menos dos compradores en común", () => {
    expect(coPurchases(gorro, catalog, orders, NOW).map((p) => p.id)).toEqual([
      "bufanda",
    ]);
  });

  it("una pieza archivada no genera sugerencias (igual que el SQL)", () => {
    expect(
      coPurchases({ ...gorro, active: false }, catalog, orders, NOW),
    ).toEqual([]);
  });
});

describe("el SQL de producción usa los mismos parámetros", () => {
  const ops = readFileSync(
    "supabase/migrations/202611280002_operations.sql",
    "utf8",
  ).replace(/\s+/g, " ");
  const co = readFileSync(
    "supabase/migrations/202611280004_co_purchases.sql",
    "utf8",
  ).replace(/\s+/g, " ");
  const R = RECOMMENDER;
  const n = (x: number) => String(x).replace(/^0/, "");

  it("mezcla 50/30/20", () =>
    expect(ops).toContain(
      `${n(R.blend.content)}*c+${n(R.blend.collaborative)}*cf+${n(R.blend.popularity)}*pop`,
    ));
  it("pesos vista/carrito/compra", () =>
    expect(ops).toContain(
      `when 'purchase' then ${R.weights.purchase} when 'add_to_cart' then ${R.weights.add_to_cart} else ${R.weights.view}`,
    ));
  it("fuerza del historial e interés", () => {
    expect(ops).toContain(`then 1.0 else ${R.historyStrength.view}`);
    expect(ops).toContain(`then ${n(R.interestBonus)} else 0`);
  });
  it("similitud 0,5 categoría · 0,3 material · 0,2 precio", () => {
    expect(ops).toContain(`.50*(p.category_id=seen.category_id)`);
    expect(ops).toContain(`.30*(lower(p.material)=lower(seen.material))`);
    expect(ops).toContain(`.20*greatest(0,1-abs(p.price-seen.price)`);
  });
  it("popularidad 70% ventas · 30% valoración", () => {
    expect(ops).toContain(`(${R.popularity.sales}*coalesce(p.recent_sales`);
    expect(ops).toContain(`+ ${R.popularity.rating}*p.recent_rating/5`);
  });
  it("8 vecinos y ventana de 90 días", () => {
    expect(ops).toContain(`v.user_id limit ${R.neighbors}`);
    expect(ops).toContain(`interval '${R.windowDays} days'`);
  });
  it("también compraron: 2 compradores, 4 piezas, solo activas", () => {
    expect(co).toContain(
      `having count(distinct b.user_id) >= ${R.coPurchase.minBuyers}`,
    );
    expect(co).toContain(`limit ${R.coPurchase.limit}`);
    expect(co).toContain(
      "join public.products p on p.id = item.product_id and p.active ",
    );
  });
});
