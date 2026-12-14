// Reglas de comercio de la vitrina: la única fuente de verdad en TypeScript.
// La usan la pantalla de checkout, el adaptador en memoria y la API.
// El SQL de Supabase (checkout_orders, set_order_status, rate_product) repite
// estos números; tests/unit/comercio.test.ts verifica que coincidan.
import type { Order, OrderItem, OrderStatus } from "./types";

/** Subtotal por local desde el cual el despacho es gratis (CLP). */
export const SHIPPING_THRESHOLD = 45000;
/** Costo de despacho por local bajo el umbral (CLP). */
export const SHIPPING_FEE = 3990;
/** La vitrina cobra 1/COMMISSION_DIVISOR del subtotal (10%). */
export const COMMISSION_DIVISOR = 10;
/** Piezas distintas por compra y unidades por pieza. */
export const CART_LIMITS = { lines: 30, unitsPerItem: 20 } as const;

/** Cuántas unidades de una pieza se pueden llevar. */
export const maxUnits = (product: { stock: number }) =>
  Math.min(product.stock, CART_LIMITS.unitsPerItem);

export function shippingFee(subtotal: number, delivery: Order["delivery"]) {
  return delivery === "shipping" && subtotal < SHIPPING_THRESHOLD
    ? SHIPPING_FEE
    : 0;
}

export function commission(subtotal: number) {
  return Math.floor(subtotal / COMMISSION_DIVISOR);
}

/** Montos de un pedido de un local. */
export function orderTotals(subtotal: number, delivery: Order["delivery"]) {
  const shipping_fee = shippingFee(subtotal, delivery);
  return {
    subtotal,
    shipping_fee,
    commission: commission(subtotal),
    total: subtotal + shipping_fee,
  };
}

type Priced = { id: string; name: string; price: number; seller_id: string };

/** Un carrito se convierte en un pedido por local. */
export function splitBySeller(
  lines: { product: Priced; quantity: number }[],
): { seller_id: string; items: OrderItem[]; subtotal: number }[] {
  const groups = new Map<string, OrderItem[]>();
  for (const { product, quantity } of lines) {
    const items = groups.get(product.seller_id) ?? [];
    items.push({
      product_id: product.id,
      name: product.name,
      quantity,
      unit_price: product.price,
    });
    groups.set(product.seller_id, items);
  }
  return [...groups].map(([seller_id, items]) => ({
    seller_id,
    items,
    subtotal: items.reduce((sum, i) => sum + i.quantity * i.unit_price, 0),
  }));
}

/** Estados permitidos: pagado → en preparación → entregado. */
export const ORDER_TRANSITIONS: Readonly<
  Partial<Record<OrderStatus, OrderStatus>>
> = { paid: "preparing", preparing: "completed" };

export function canTransition(from: OrderStatus, to: OrderStatus) {
  return ORDER_TRANSITIONS[from] === to;
}

/** Solo valora una pieza quien la compró. */
export function canReview(
  orders: Pick<Order, "user_id" | "items">[],
  userId: string,
  productId: string,
) {
  return orders.some(
    (o) =>
      o.user_id === userId && o.items.some((i) => i.product_id === productId),
  );
}

export const MESSAGES = {
  stockChanged: "El stock cambió. Revisa las cantidades de tu carrito",
  priceChanged:
    "El precio cambió. Actualiza el carrito para confirmar el total",
  badTransition: "El pedido no admite ese cambio de estado.",
  reviewNeedsPurchase: "Solo puedes valorar piezas que compraste.",
  productConflict:
    "El producto o su stock cambiaron. Actualiza la página y vuelve a intentarlo.",
  productNotFound: "Producto no encontrado.",
} as const;
