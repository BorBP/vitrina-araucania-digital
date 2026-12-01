import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  canReview,
  canTransition,
  commission,
  orderTotals,
  SHIPPING_FEE,
  SHIPPING_THRESHOLD,
  shippingFee,
  splitBySeller,
} from "@/lib/comercio";

const sql = readFileSync(
  "supabase/migrations/202611280002_operations.sql",
  "utf8",
).replace(/\s+/g, " ");

describe("reglas de comercio", () => {
  it("cobra despacho solo bajo el umbral y solo con envío", () => {
    expect(shippingFee(SHIPPING_THRESHOLD - 1, "shipping")).toBe(SHIPPING_FEE);
    expect(shippingFee(SHIPPING_THRESHOLD, "shipping")).toBe(0);
    expect(shippingFee(1000, "pickup")).toBe(0);
  });

  it("calcula una comisión del 10% redondeada hacia abajo", () => {
    expect(commission(32900)).toBe(3290);
    expect(commission(18999)).toBe(1899);
  });

  it("arma los montos de un pedido", () => {
    expect(orderTotals(20000, "shipping")).toEqual({
      subtotal: 20000,
      shipping_fee: 3990,
      commission: 2000,
      total: 23990,
    });
  });

  it("divide el carrito en un pedido por local", () => {
    const piece = (id: string, seller_id: string, price: number) => ({
      id,
      name: id,
      price,
      seller_id,
    });
    const groups = splitBySeller([
      { product: piece("a", "local-1", 10000), quantity: 2 },
      { product: piece("b", "local-2", 5000), quantity: 1 },
      { product: piece("c", "local-1", 3000), quantity: 1 },
    ]);
    expect(groups.map((g) => [g.seller_id, g.subtotal, g.items.length])).toEqual(
      [
        ["local-1", 23000, 2],
        ["local-2", 5000, 1],
      ],
    );
  });

  it("solo permite pagado → en preparación → entregado", () => {
    expect(canTransition("paid", "preparing")).toBe(true);
    expect(canTransition("preparing", "completed")).toBe(true);
    expect(canTransition("paid", "completed")).toBe(false);
    expect(canTransition("completed", "preparing")).toBe(false);
  });

  it("solo deja valorar a quien compró la pieza", () => {
    const orders = [{ user_id: "u1", items: [{ product_id: "p1" }] }] as never;
    expect(canReview(orders, "u1", "p1")).toBe(true);
    expect(canReview(orders, "u1", "p2")).toBe(false);
    expect(canReview(orders, "u2", "p1")).toBe(false);
  });
});

describe("el SQL de Supabase usa las mismas reglas", () => {
  it("despacho y comisión en checkout_orders", () => {
    expect(sql).toContain(
      `grouped.subtotal<${SHIPPING_THRESHOLD} then ${SHIPPING_FEE} else 0`,
    );
    expect(sql).toContain("grouped.subtotal/10");
  });

  it("transiciones en set_order_status", () => {
    expect(sql).toContain(
      "(status='paid' and p_status='preparing') or (status='preparing' and p_status='completed')",
    );
  });

  it("compra previa en rate_product", () => {
    expect(sql).toMatch(
      /rate_product.*o\.user_id=actor and i\.product_id=p_product/,
    );
  });
});
