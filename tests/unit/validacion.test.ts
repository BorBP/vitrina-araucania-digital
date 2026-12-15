import { describe, expect, it } from "vitest";
import {
  assertSameOrigin,
  imageMatchesType,
  parseCheckout,
  parseCredentials,
  parseEvents,
  parseProductChange,
} from "@/lib/validacion";

const ID = "00000000-0000-4004-8000-000000000001";
const checkout = (extra: Record<string, unknown> = {}) => ({
  items: [{ product_id: ID, quantity: 1, expected_price: 32900 }],
  delivery: "pickup",
  payment: "approved",
  request_id: "00000000-0000-4000-8000-0000000000aa",
  ...extra,
});
const status = (fn: () => unknown) => {
  try {
    fn();
  } catch (error) {
    return (error as { status: number }).status;
  }
  return 200;
};

describe("validación de la compra", () => {
  it("acepta una compra válida", () => {
    expect(parseCheckout(checkout()).request_id).toMatch(/aa$/);
  });
  it("rechaza más de 20 unidades o 30 piezas distintas", () => {
    expect(
      status(() =>
        parseCheckout(
          checkout({
            items: [{ product_id: ID, quantity: 21, expected_price: 1 }],
          }),
        ),
      ),
    ).toBe(400);
    const many = Array.from({ length: 31 }, (_, i) => ({
      product_id: "00000000-0000-4004-8000-" + String(i).padStart(12, "0"),
      quantity: 1,
      expected_price: 1000,
    }));
    expect(status(() => parseCheckout(checkout({ items: many })))).toBe(400);
  });
  it("exige dirección para despacho", () => {
    expect(
      status(() => parseCheckout(checkout({ delivery: "shipping" }))),
    ).toBe(400);
  });
  it("el pago rechazado responde 402", () => {
    expect(status(() => parseCheckout(checkout({ payment: "declined" })))).toBe(
      402,
    );
  });
});

describe("otras entradas", () => {
  it("credenciales: correo válido y ruta conocida", () => {
    expect(
      status(() =>
        parseCredentials({ email: "x", password: "12345678" }, "login"),
      ),
    ).toBe(400);
    expect(
      status(() =>
        parseCredentials({ email: "a@b.cl", password: "12345678" }, "otra"),
      ),
    ).toBe(404);
    expect(
      parseCredentials({ email: "A@B.CL", password: "12345678" }, "login")
        .email,
    ).toBe("a@b.cl");
  });
  it("eventos: visit sin pieza, el resto con pieza", () => {
    expect(parseEvents({ kind: "visit" })).toEqual([
      { kind: "visit", productId: null },
    ]);
    expect(status(() => parseEvents({ kind: "view" }))).toBe(400);
  });
  it("pieza: archivar no exige datos; guardar sí", () => {
    expect(parseProductChange({ id: ID, archive: true }, () => true)).toEqual({
      kind: "archive",
      id: ID,
    });
    expect(status(() => parseProductChange({ name: "x" }, () => true))).toBe(
      400,
    );
  });
  it("pieza: rechaza imágenes no permitidas", () => {
    const body = {
      name: "Manta",
      description: "Tejida a mano",
      material: "Lana",
      category_id: ID,
      price: 1000,
      stock: 1,
      image: "https://ejemplo.com/x.jpg",
    };
    expect(status(() => parseProductChange(body, () => false))).toBe(400);
    expect(parseProductChange(body, () => true).kind).toBe("save");
  });
  it("imagen: revisa los bytes, no solo la extensión", () => {
    const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);
    expect(imageMatchesType(png, "png")).toBe(true);
    expect(imageMatchesType(png, "jpeg")).toBe(false);
  });
  it("origen: acepta el host real cuando next start normaliza request.url y rechaza origen ajeno", () => {
    const loopback = new Request("http://localhost:3102/api/events", {
      method: "POST",
      headers: { origin: "http://127.0.0.1:3102", host: "127.0.0.1:3102" },
    });
    expect(() => assertSameOrigin(loopback)).not.toThrow();

    const forwarded = new Request("http://localhost:3000/api/events", {
      method: "POST",
      headers: {
        origin: "https://vitrina.example.cl",
        "x-forwarded-host": "vitrina.example.cl",
      },
    });
    expect(() => assertSameOrigin(forwarded)).not.toThrow();

    const cross = new Request("http://localhost:3102/api/events", {
      method: "POST",
      headers: { origin: "https://evil.example", host: "127.0.0.1:3102" },
    });
    expect(status(() => assertSameOrigin(cross))).toBe(403);
  });
});
