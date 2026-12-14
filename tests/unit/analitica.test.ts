// Pruebas de analítica (determinismo RFM, frecuencia por canasta, DST Chile) y Origin: null.
import { describe, expect, it } from "vitest";
import { POST } from "@/app/api/[[...path]]/route";
import { analytics, rfm } from "@/lib/algorithms";
import { createMemoryState, memoryStore } from "@/lib/store/memory";
import type { CookieJar } from "@/lib/store/types";
import type { Order } from "@/lib/types";
import { assertUploadContentLength } from "@/lib/validacion";

const NOW = Date.UTC(2026, 8, 15, 16, 0, 0);
const daysAgo = (days: number, anchor = NOW) =>
  new Date(anchor - days * 86_400_000).toISOString();

function makeOrder(
  id: string,
  user_id: string,
  seller_id: string,
  subtotal: number,
  created_at: string,
  request_id?: string | null,
): Order {
  return {
    id,
    user_id,
    seller_id,
    session_id: "sess-" + id,
    request_id: request_id ?? null,
    delivery: "pickup",
    shipping_address: null,
    subtotal,
    shipping_fee: 0,
    commission: Math.floor(subtotal / 10),
    total: subtotal,
    status: "paid",
    created_at,
    items: [
      { product_id: "p1", name: "Pieza", quantity: 1, unit_price: subtotal },
    ],
  };
}

describe("analítica y RFM determinista", () => {
  it("RFM K-Means entrega exactamente los mismos segmentos sin importar el orden de las filas", () => {
    const orders: Order[] = [
      makeOrder("o1", "u-top", "s1", 95000, daysAgo(1), "req-1"),
      makeOrder("o2", "u-top", "s1", 85000, daysAgo(3), "req-2"),
      makeOrder("o3", "u-top", "s1", 70000, daysAgo(6), "req-3"),
      makeOrder("o4", "u-mid-a", "s1", 32000, daysAgo(18), "req-4"),
      makeOrder("o5", "u-mid-a", "s2", 28000, daysAgo(25), "req-5"),
      makeOrder("o6", "u-mid-b", "s1", 35000, daysAgo(20), "req-6"),
      makeOrder("o7", "u-mid-b", "s2", 22000, daysAgo(30), "req-7"),
      makeOrder("o8", "u-low-a", "s1", 9000, daysAgo(75), "req-8"),
      makeOrder("o9", "u-low-b", "s2", 11000, daysAgo(82), "req-9"),
    ];

    const baseline = rfm(orders, NOW);
    const reversed = rfm([...orders].reverse(), NOW);
    const rotated = rfm([...orders.slice(4), ...orders.slice(0, 4)], NOW);
    const interleaved = rfm(
      [
        orders[7],
        orders[2],
        orders[5],
        orders[0],
        orders[8],
        orders[3],
        orders[1],
        orders[6],
        orders[4],
      ],
      NOW,
    );

    expect(reversed).toEqual(baseline);
    expect(rotated).toEqual(baseline);
    expect(interleaved).toEqual(baseline);
  });

  it("RFM agrupa compras multivendedor por request_id para no inflar la frecuencia", () => {
    // Un solo checkout con 3 vendedores distintos comparte request_id → frecuencia debe ser 1.
    const multiSellerOrders: Order[] = [
      makeOrder("o1", "u1", "s1", 15000, daysAgo(2), "shared-basket"),
      makeOrder("o2", "u1", "s2", 20000, daysAgo(2), "shared-basket"),
      makeOrder("o3", "u1", "s3", 10000, daysAgo(2), "shared-basket"),
    ];
    const [segment] = rfm(multiSellerOrders, NOW);
    expect(segment.customers).toBe(1);
    expect(segment.frequency).toBe(1);
    expect(segment.monetary).toBe(45000);
  });

  it("serie diaria de 14 días en America/Santiago no duplica ni salta fechas en cambios de hora (23h y 25h)", () => {
    // 2026 en Chile: cambio a horario de invierno el sábado 4/domingo 5 de abril (25h)
    // y cambio a horario de verano el sábado 5/domingo 6 de septiembre (23h).
    const dstAnchors = [
      Date.UTC(2026, 3, 5, 3, 30, 0), // 2026-04-05 00:30 CLT tras día de 25h
      Date.UTC(2026, 3, 6, 3, 30, 0), // noche siguiente al cambio de abril
      Date.UTC(2026, 8, 6, 3, 30, 0), // 2026-09-06 00:30 CLST tras día de 23h
      Date.UTC(2026, 8, 7, 3, 30, 0), // noche siguiente al cambio de septiembre
    ];

    for (const anchor of dstAnchors) {
      const report = analytics([], [], [], anchor);
      expect(report.daily).toHaveLength(14);
      const uniqueLabels = new Set(report.daily.map((d) => d.date));
      expect(uniqueLabels.size).toBe(14);
    }
  });
});

describe("seguridad de cabecera Origin en POST", () => {
  it("rechaza Origin: null con 403 en lugar de 500", async () => {
    const req = new Request("http://localhost:3000/api/events", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "null",
      },
      body: JSON.stringify({ kind: "visit" }),
    });
    const res = await POST(req, {
      params: Promise.resolve({ path: ["events"] }),
    });
    expect(res.status).toBe(403);
    const body = (await res.json()) as { error: string };
    expect(body.error).toMatch(/origen/i);
  });

  it("rechaza un origen externo con 403", async () => {
    const req = new Request("http://localhost:3000/api/events", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://sitio-externo.example",
      },
      body: JSON.stringify({ kind: "visit" }),
    });
    const res = await POST(req, {
      params: Promise.resolve({ path: ["events"] }),
    });
    expect(res.status).toBe(403);
  });

  it("rechaza subidas mayores a 3 MiB por Content-Length antes de leer multipart", () => {
    const huge = new Request("http://localhost:3000/api/seller/media", {
      method: "POST",
      headers: { "content-length": String(4 * 1024 * 1024) },
    });
    expect(() => assertUploadContentLength(huge)).toThrow();
    try {
      assertUploadContentLength(huge);
    } catch (error) {
      expect((error as { status: number }).status).toBe(413);
    }

    const ok = new Request("http://localhost:3000/api/seller/media", {
      method: "POST",
      headers: { "content-length": String(2 * 1024 * 1024) },
    });
    expect(() => assertUploadContentLength(ok)).not.toThrow();
  });
});

describe("tiendas públicas y sincronización de foto principal", () => {
  function fakeJar(): CookieJar {
    const map = new Map<string, string>();
    return {
      get: (n) => (map.has(n) ? { value: map.get(n)! } : undefined),
      getAll: () => [...map].map(([name, value]) => ({ name, value })),
      set: (n, v) => void map.set(n, v),
      delete: (n) => void map.delete(n),
    };
  }

  it("sellers() y catalog() omiten user_id y saveProduct actualiza la foto principal", async () => {
    const store = memoryStore(createMemoryState(), fakeJar(), "secreto");
    const sellers = await store.sellers();
    expect(sellers).toHaveLength(12);
    expect(sellers.every((s) => !("user_id" in s))).toBe(true);

    const sellerUser = {
      id: "00000000-0000-4002-8000-000000000002",
      name: "Vendedor",
      role: "vendedor" as const,
    };
    const shop = (await store.sellerOf(sellerUser))!;
    const workspace = await store.sellerWorkspace(shop);
    const piece = workspace.products[0];
    await store.saveProduct(shop, {
      id: piece.id,
      input: {
        name: piece.name,
        description: piece.description,
        category_id: piece.category_id,
        material: piece.material,
        price: piece.price,
        stock: piece.stock,
        image: "/fotos/pieza-2.webp",
        active: true,
      },
      expectedStock: piece.stock,
    });
    const updated = (await store.catalog()).products.find(
      (p) => p.id === piece.id,
    )!;
    expect(updated.image).toBe("/fotos/pieza-2.webp");
    expect(updated.images[0]).toBe("/fotos/pieza-2.webp");
  });
});
