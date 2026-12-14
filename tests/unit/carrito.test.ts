import { describe, expect, it } from "vitest";
import {
  addToCart,
  cartSnapshot,
  checkoutRequest,
  reconcile,
  restoreCart,
  setQuantity,
} from "@/lib/carrito";
import { CART_LIMITS } from "@/lib/comercio";
import type { CartLine, Product } from "@/lib/types";

const piece = (id: string, stock = 5, price = 10000) =>
  ({
    id,
    name: "Pieza " + id,
    stock,
    price,
    image: "/fotos/x.webp",
    images: [],
  }) as unknown as Product;

describe("carrito", () => {
  it("agrega y suma unidades sin pasar el stock", () => {
    let cart: CartLine[] = [];
    cart = addToCart(cart, piece("a", 3), 2).cart;
    const result = addToCart(cart, piece("a", 3), 5);
    expect(result.cart[0].quantity).toBe(3);
    expect(addToCart(result.cart, piece("a", 3)).added).toBe(false);
  });

  it("no pasa de 20 unidades aunque haya más stock", () => {
    const { cart } = addToCart([], piece("a", 100), 50);
    expect(cart[0].quantity).toBe(CART_LIMITS.unitsPerItem);
  });

  it("no acepta más de 30 piezas distintas", () => {
    let cart: CartLine[] = [];
    for (let i = 0; i < CART_LIMITS.lines; i++)
      cart = addToCart(cart, piece("p" + i)).cart;
    const result = addToCart(cart, piece("otra"));
    expect(result.added).toBe(false);
    expect(result.notice).toContain("30");
  });

  it("cantidad 0 quita la pieza", () => {
    const { cart } = addToCart([], piece("a"));
    expect(setQuantity(cart, "a", 0)).toEqual([]);
    expect(setQuantity(cart, "a", 99)[0].quantity).toBe(5);
  });

  it("al actualizar, toma el precio nuevo y quita lo agotado", () => {
    const cart = [
      { product: piece("a", 5, 10000), quantity: 4 },
      { product: piece("b"), quantity: 1 },
    ];
    const fresh = reconcile(cart, [piece("a", 2, 12000), piece("b", 0)]);
    expect(fresh).toEqual([{ product: piece("a", 2, 12000), quantity: 2 }]);
  });

  it("guarda sin fotos base64 y migra fotos antiguas al restaurar", () => {
    const heavy = { ...piece("a"), image: "data:image/png;base64,AAAA" };
    expect(
      cartSnapshot([{ product: heavy, quantity: 1 }])[0].product.image,
    ).toBe("/fotos/rubro-ceramica.webp");
    const old = { ...piece("a"), image: "/art/pieza-3.svg" };
    expect(restoreCart([{ product: old, quantity: 1 }])[0].product.image).toBe(
      "/fotos/pieza-3.webp",
    );
  });
});

describe("token anti doble cobro", () => {
  const cart = [{ product: piece("a"), quantity: 1 }];
  let n = 0;
  const id = () => "id-" + ++n;

  it("reintentar la misma compra reusa el request_id", () => {
    const first = checkoutRequest(cart, "pickup", "", "approved", null, id);
    const retry = checkoutRequest(
      cart,
      "pickup",
      "",
      "approved",
      first.token,
      id,
    );
    expect(retry.body.request_id).toBe(first.body.request_id);
  });

  it("si cambia el carrito o la entrega, es otra compra", () => {
    const first = checkoutRequest(cart, "pickup", "", "approved", null, id);
    const shipping = checkoutRequest(
      cart,
      "shipping",
      "Calle 123, Temuco",
      "approved",
      first.token,
      id,
    );
    expect(shipping.body.request_id).not.toBe(first.body.request_id);
  });

  it("cambiar solo el resultado del pago simulado no cambia la compra", () => {
    const declined = checkoutRequest(cart, "pickup", "", "declined", null, id);
    const approved = checkoutRequest(
      cart,
      "pickup",
      "",
      "approved",
      declined.token,
      id,
    );
    expect(approved.body.request_id).toBe(declined.body.request_id);
  });
});
