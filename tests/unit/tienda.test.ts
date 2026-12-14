// Contrato de la Tienda probado con el adaptador en memoria.
import { beforeEach, describe, expect, it } from "vitest";
import { createMemoryState, memoryStore } from "@/lib/store/memory";
import type { CookieJar, Store } from "@/lib/store/types";
import { AppError } from "@/lib/errors";
import type { Profile } from "@/lib/types";

const cliente: Profile = {
  id: "00000000-0000-4002-8000-000000000001",
  name: "Cliente",
  role: "cliente",
};
const vendedor: Profile = {
  id: "00000000-0000-4002-8000-000000000002",
  name: "Vendedor",
  role: "vendedor",
};
const MANTA = "00000000-0000-4004-8000-000000000001"; // $32.900, stock 3, local 1
const BUFANDA = "00000000-0000-4004-8000-000000000002"; // $18.900, local 1

function fakeJar(): CookieJar {
  const values = new Map<string, string>();
  return {
    get: (name) =>
      values.has(name) ? { value: values.get(name)! } : undefined,
    getAll: () => [...values].map(([name, value]) => ({ name, value })),
    set: (name, value) => void values.set(name, value),
    delete: (name) => void values.delete(name),
  };
}

let store: Store;
beforeEach(() => {
  store = memoryStore(createMemoryState(), fakeJar(), "secreto-de-prueba");
});

const checkout = (items: { id: string; quantity: number; price: number }[]) =>
  store.checkout(cliente, crypto.randomUUID(), {
    request_id: crypto.randomUUID(),
    delivery: "shipping",
    address: "Calle Falsa 123, Temuco",
    payment: "approved",
    items: items.map((i) => ({
      product_id: i.id,
      quantity: i.quantity,
      expected_price: i.price,
    })),
  });

async function stockOf(id: string) {
  const local = (await store.sellerOf(vendedor))!;
  return (await store.sellerWorkspace(local)).products.find((p) => p.id === id)!
    .stock;
}

describe("Tienda (adaptador en memoria)", () => {
  it("inicia sesión con las cuentas demo y recuerda al usuario", async () => {
    expect(
      await store.login("cliente@vitrina.example", "mala-clave"),
    ).toBeNull();
    const profile = await store.login(
      "cliente@vitrina.example",
      "AraucaniaDemo26!",
    );
    expect(profile?.role).toBe("cliente");
    expect((await store.currentUser())?.id).toBe(profile?.id);
    await store.logout();
    expect(await store.currentUser()).toBeNull();
  });

  it("checkout crea un pedido por local, cobra comisión y descuenta stock", async () => {
    const before = await stockOf(MANTA);
    const orders = await checkout([
      { id: MANTA, quantity: 1, price: 32900 },
      { id: BUFANDA, quantity: 1, price: 18900 },
    ]);
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({
      subtotal: 51800,
      shipping_fee: 0,
      commission: 5180,
      total: 51800,
      status: "paid",
    });
    expect(await stockOf(MANTA)).toBe(before - 1);
  });

  it("checkout es idempotente con el mismo request_id", async () => {
    const input = {
      request_id: crypto.randomUUID(),
      delivery: "pickup" as const,
      payment: "approved" as const,
      items: [{ product_id: BUFANDA, quantity: 1, expected_price: 18900 }],
    };
    const first = await store.checkout(cliente, "s", input);
    const second = await store.checkout(cliente, "s", input);
    expect(second.map((o) => o.id)).toEqual(first.map((o) => o.id));
  });

  it("rechaza con 409 si cambió el precio o falta stock", async () => {
    await expect(
      checkout([{ id: MANTA, quantity: 1, price: 1 }]),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      checkout([{ id: MANTA, quantity: 99, price: 32900 }]),
    ).rejects.toBeInstanceOf(AppError);
  });

  it("el vendedor avanza el estado del pedido solo en orden", async () => {
    const [order] = await checkout([
      { id: BUFANDA, quantity: 1, price: 18900 },
    ]);
    const local = (await store.sellerOf(vendedor))!;
    await expect(
      store.setOrderStatus(local, order.id, "completed"),
    ).rejects.toMatchObject({ status: 409 });
    await store.setOrderStatus(local, order.id, "preparing");
    await store.setOrderStatus(local, order.id, "completed");
  });

  it("no pisa una venta al editar stock con un valor viejo", async () => {
    const local = (await store.sellerOf(vendedor))!;
    const piece = (await store.sellerWorkspace(local)).products.find(
      (p) => p.id === BUFANDA,
    )!;
    const input = {
      name: piece.name,
      description: piece.description,
      material: piece.material,
      category_id: piece.category_id,
      price: piece.price,
      stock: 50,
      image: piece.image,
      active: true,
    };
    await checkout([{ id: BUFANDA, quantity: 1, price: piece.price }]);
    await expect(
      store.saveProduct(local, {
        id: BUFANDA,
        input,
        expectedStock: piece.stock,
      }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it("guarda el precio anterior como referencia al bajar el precio", async () => {
    const local = (await store.sellerOf(vendedor))!;
    const piece = (await store.catalog()).products.find(
      (p) => p.id === BUFANDA,
    )!;
    await store.saveProduct(local, {
      id: BUFANDA,
      input: { ...piece, price: piece.price - 1000 },
    });
    const updated = (await store.catalog()).products.find(
      (p) => p.id === BUFANDA,
    )!;
    expect(updated.reference_price).toBe(piece.price);
  });

  it("solo deja valorar piezas compradas", async () => {
    await expect(store.rate(cliente, MANTA, 5)).resolves.toBeUndefined();
    const stranger = { ...cliente, id: crypto.randomUUID() };
    await expect(store.rate(stranger, MANTA, 5)).rejects.toMatchObject({
      status: 403,
    });
  });

  it("acepta las fotos de la vitrina y rechaza URLs externas", () => {
    expect(store.isAllowedImage("/fotos/pieza-1.webp")).toBe(true);
    expect(store.isAllowedImage("https://ejemplo.com/foto.jpg")).toBe(false);
  });
});
