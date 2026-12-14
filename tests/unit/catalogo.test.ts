import { describe, expect, it } from "vitest";
import {
  filtersFrom,
  homeView,
  localesView,
  localView,
  productView,
  searchCatalog,
} from "@/lib/catalogo";
import { createMemoryState, memoryCatalog } from "@/lib/store/memory";

const catalog = memoryCatalog(createMemoryState());
const search = (query: string) =>
  searchCatalog(catalog, filtersFrom(new URLSearchParams(query)));

describe("búsqueda del catálogo", () => {
  it("sin filtros devuelve las 60 piezas activas", () => {
    expect(search("").products).toHaveLength(60);
  });

  it("ignora tildes y mayúsculas", () => {
    const conTilde = search("q=Cerámica").products.map((p) => p.id);
    expect(conTilde.length).toBeGreaterThan(0);
    expect(search("q=ceramica").products.map((p) => p.id)).toEqual(conTilde);
  });

  it("exige que aparezcan todas las palabras", () => {
    const both = search("q=bufanda bruma").products;
    expect(both.map((p) => p.name)).toEqual(["Bufanda Bruma"]);
    expect(search("q=bufanda inexistentexyz").products).toEqual([]);
  });

  it("filtra por precio y ordena de menor a mayor", () => {
    const prices = search("min=10000&max=20000&sort=price_asc").products.map(
      (p) => p.price,
    );
    expect(prices.length).toBeGreaterThan(0);
    expect(prices.every((x) => x >= 10000 && x <= 20000)).toBe(true);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
  });

  it("“Locatarios del Mercado” deja solo locales históricos", () => {
    const products = search("historical=1").products;
    expect(products.length).toBeGreaterThan(0);
    expect(
      products.every((p) => p.seller.origen === "ex_locatario_mercado"),
    ).toBe(true);
  });

  it("puede pedir solo ciertas piezas (refresco del carrito)", () => {
    const [a, b] = catalog.products;
    expect(
      search("ids=" + [a.id, b.id].join(","))
        .products.map((p) => p.id)
        .sort(),
    ).toEqual([a.id, b.id].sort());
  });

  it("un precio mínimo inválido no devuelve nada (como antes)", () => {
    expect(search("min=abc").products).toEqual([]);
  });
});

describe("vistas", () => {
  it("inicio: 4 populares con stock y 4 recomendadas", () => {
    const view = homeView(catalog, []);
    expect(view.popular).toHaveLength(4);
    expect(view.popular.every((p) => p.stock > 0)).toBe(true);
    expect(view.sellers.every((s) => s.featured)).toBe(true);
  });

  it("locales ordenados por número y lista de pasillos", () => {
    const view = localesView(catalog, {});
    const numbers = view.locales.map((l) => l.local_number);
    expect(numbers).toEqual([...numbers].sort((a, b) => a - b));
    expect(view.sectors.length).toBeGreaterThan(0);
  });

  it("un local inexistente da null", () => {
    expect(localView(catalog, "no-existe")).toBeNull();
  });

  it("la ficha no se recomienda a sí misma ni muestra agotados", () => {
    const product = catalog.products[0];
    const ranking = catalog.products.map((p) => ({
      product: p,
      scores: { content: 0, collaborative: 0, popularity: 0, total: 0 },
    }));
    const soldOut = { ...catalog.products[1], stock: 0 };
    const view = productView(
      {
        ...catalog,
        products: [...catalog.products.slice(2), product, soldOut],
      },
      product,
      ranking,
      [soldOut.id],
    );
    expect(view.similar.some((p) => p.id === product.id)).toBe(false);
    expect(view.similar.every((p) => p.stock > 0)).toBe(true);
    expect(view.recommended.some((r) => r.product.id === product.id)).toBe(
      false,
    );
    expect(view.alsoBought).toEqual([]);
  });
});
