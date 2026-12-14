// Carrito: operaciones puras sobre las líneas del carrito. La pantalla guarda
// el estado y muestra los avisos; aquí viven las reglas.
import { CART_LIMITS, maxUnits } from "./comercio";
import type { CartLine, Checkout, Product } from "./types";

/** Agrega unidades respetando el stock y los límites; dice qué avisar. */
export function addToCart(
  cart: CartLine[],
  product: Product,
  count = 1,
): { cart: CartLine[]; added: boolean; notice: string } {
  const current = cart.find((line) => line.product.id === product.id);
  if (!current && cart.length >= CART_LIMITS.lines)
    return {
      cart,
      added: false,
      notice: `Puedes comprar hasta ${CART_LIMITS.lines} piezas distintas por pedido.`,
    };
  if ((current?.quantity ?? 0) >= maxUnits(product))
    return { cart, added: false, notice: "Ya tienes el máximo disponible." };
  const quantity = Math.min(
    (current?.quantity ?? 0) + count,
    maxUnits(product),
  );
  return {
    cart: current
      ? cart.map((line) =>
          line.product.id === product.id ? { product, quantity } : line,
        )
      : [...cart, { product, quantity }],
    added: true,
    notice: "Agregaste " + product.name + " al carrito.",
  };
}

/** Cambia la cantidad; 0 o menos quita la pieza. */
export function setQuantity(cart: CartLine[], id: string, count: number) {
  return count <= 0
    ? cart.filter((line) => line.product.id !== id)
    : cart.map((line) =>
        line.product.id === id
          ? { ...line, quantity: Math.min(count, maxUnits(line.product)) }
          : line,
      );
}

/** Pone precios y stock vigentes; quita lo agotado o retirado. */
export function reconcile(cart: CartLine[], current: Product[]) {
  const byId = new Map(current.map((product) => [product.id, product]));
  return cart.flatMap((line) => {
    const product = byId.get(line.product.id);
    return product && product.stock > 0
      ? [{ product, quantity: Math.min(product.stock, line.quantity) }]
      : [];
  });
}

export const cartIds = (cart: CartLine[]) =>
  cart.map((line) => line.product.id);

export type CheckoutToken = { details: string; id: string };

/**
 * Arma la compra con un request_id estable: si el cliente reintenta la misma
 * compra (por ejemplo, tras un corte), se reusa el id y el servidor no cobra
 * dos veces. Si cambió el carrito, la entrega o la dirección, se genera uno nuevo.
 */
export function checkoutRequest(
  cart: CartLine[],
  delivery: Checkout["delivery"],
  address: string,
  payment: Checkout["payment"],
  previous: CheckoutToken | null,
  newId: () => string = () => crypto.randomUUID(),
): { body: Checkout; token: CheckoutToken } {
  const items = cart.map((line) => ({
    product_id: line.product.id,
    quantity: line.quantity,
    expected_price: line.product.price,
  }));
  const details = JSON.stringify({ items, delivery, address });
  const token =
    previous?.details === details ? previous : { details, id: newId() };
  return {
    body: { items, delivery, address, payment, request_id: token.id },
    token,
  };
}

const legacyPhoto = (url: string) =>
  url.replace(/^\/art\/(pieza-\d+(?:-detalle)?)\.svg$/, "/fotos/$1.webp");

/** Carrito guardado en el navegador: migra fotos antiguas. */
export function restoreCart(saved: CartLine[]): CartLine[] {
  return saved.map((line) => ({
    ...line,
    product: {
      ...line.product,
      image: legacyPhoto(line.product.image),
      images: line.product.images.map(legacyPhoto),
    },
  }));
}

/** Versión para guardar: no guarda fotos subidas en base64 (pesan mucho). */
export function cartSnapshot(cart: CartLine[]): CartLine[] {
  return cart.map((line) =>
    line.product.image.startsWith("data:")
      ? {
          ...line,
          product: {
            ...line.product,
            image: "/fotos/rubro-ceramica.webp",
            images: [],
          },
        }
      : line,
  );
}
