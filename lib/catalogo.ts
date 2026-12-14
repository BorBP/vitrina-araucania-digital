// Vistas del catálogo: búsqueda, inicio, locales y ficha de producto.
// Funciones puras: reciben el catálogo (y el ranking ya calculado) y devuelven
// la respuesta del contrato. La API solo lee parámetros y responde.
import { similarity } from "./algorithms";
import type {
  CatalogResponse,
  HomeResponse,
  LocalesResponse,
  LocalResponse,
  ProductDetail,
} from "./contrato";
import type { Catalog, Product, Recommendation } from "./types";

/** Minúsculas y sin tildes, para buscar "ceramica" y encontrar "Cerámica". */
export const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** Más vendido primero; empata por valoración y luego por id (orden estable). */
export const popular = (a: Product, b: Product) =>
  b.recent_sales - a.recent_sales ||
  b.recent_rating - a.recent_rating ||
  a.id.localeCompare(b.id);

const topInStock = (products: Product[], limit = 4) =>
  products
    .filter((p) => p.stock > 0)
    .sort(popular)
    .slice(0, limit);

export type CatalogFilters = {
  q?: string;
  category?: string;
  material?: string;
  commune?: string;
  seller?: string;
  sector?: string;
  historical?: boolean;
  min?: number;
  max?: number;
  ids?: string[];
  sort?: string;
};

/** Lee los filtros de la URL de /catalogo. */
export function filtersFrom(params: URLSearchParams): CatalogFilters {
  const text = (key: string) => params.get(key) || undefined;
  const number = (key: string) =>
    params.get(key) ? Number(params.get(key)) : undefined;
  return {
    q: text("q"),
    category: text("category"),
    material: text("material"),
    commune: text("commune"),
    seller: text("seller"),
    sector: text("sector"),
    historical: params.get("historical") === "1",
    min: number("min"),
    max: number("max"),
    ids: params.get("ids")?.split(",").filter(Boolean),
    sort: text("sort"),
  };
}

/** Búsqueda del catálogo: todas las palabras deben aparecer, sin importar tildes. */
export function searchCatalog(
  catalog: Catalog,
  f: CatalogFilters,
): CatalogResponse {
  const words = normalize(f.q ?? "")
    .split(/\s+/)
    .filter(Boolean);
  const ids = f.ids ? new Set(f.ids) : null;
  const match = catalog.products.filter((p) => {
    const searchable = normalize(
      [
        p.name,
        p.description,
        p.material,
        p.category.name,
        p.seller.name,
        p.seller.artisan,
        p.seller.commune,
        p.seller.sector,
        "local " + p.seller.local_number,
      ].join(" "),
    );
    return (
      words.every((word) => searchable.includes(word)) &&
      (!ids || ids.has(p.id)) &&
      (!f.category || p.category.slug === f.category) &&
      (!f.material || p.material === f.material) &&
      (!f.commune || p.seller.commune === f.commune) &&
      (!f.seller || p.seller_id === f.seller) &&
      (!f.historical || p.seller.origen === "ex_locatario_mercado") &&
      (!f.sector || p.seller.sector === f.sector) &&
      (f.min === undefined || p.price >= f.min) &&
      (f.max === undefined || p.price <= f.max)
    );
  });
  match.sort(
    f.sort === "price_asc"
      ? (a, b) => a.price - b.price
      : f.sort === "price_desc"
        ? (a, b) => b.price - a.price
        : popular,
  );
  return {
    products: match,
    categories: catalog.categories,
    sellers: catalog.sellers,
    materials: [...new Set(catalog.products.map((p) => p.material))].sort(
      (a, b) => a.localeCompare(b, "es"),
    ),
  };
}

export function homeView(
  catalog: Catalog,
  ranking: Recommendation[],
): HomeResponse {
  return {
    categories: catalog.categories,
    sellers: catalog.sellers.filter((s) => s.featured),
    popular: topInStock(catalog.products),
    recommended: ranking.slice(0, 4),
  };
}

export function localesView(
  catalog: Pick<Catalog, "sellers">,
  f: { historical?: boolean; sector?: string },
): LocalesResponse {
  return {
    locales: catalog.sellers
      .filter((l) => !f.historical || l.origen === "ex_locatario_mercado")
      .filter((l) => !f.sector || l.sector === f.sector)
      .sort((a, b) => a.local_number - b.local_number),
    sectors: [...new Set(catalog.sellers.map((l) => l.sector))].sort((a, b) =>
      a.localeCompare(b, "es-CL"),
    ),
  };
}

/** Un local con sus piezas, o null si no existe. */
export function localView(catalog: Catalog, id: string): LocalResponse | null {
  const seller = catalog.sellers.find((l) => l.id === id);
  if (!seller) return null;
  return {
    seller,
    products: catalog.products.filter((p) => p.seller_id === id).sort(popular),
  };
}

/** Ficha: similares por contenido, ranking personal y "también compraron". */
export function productView(
  catalog: Catalog,
  product: Product,
  ranking: Recommendation[],
  coPurchaseIds: string[],
): ProductDetail {
  const byId = new Map(catalog.products.map((p) => [p.id, p]));
  return {
    product,
    similar: catalog.products
      .filter((p) => p.id !== product.id && p.stock > 0)
      .sort(
        (a, b) =>
          similarity(product, b) - similarity(product, a) || popular(a, b),
      )
      .slice(0, 4),
    recommended: ranking.filter((r) => r.product.id !== product.id).slice(0, 4),
    alsoBought: coPurchaseIds.flatMap((id) => {
      const entry = byId.get(id);
      return entry?.stock ? [entry] : [];
    }),
  };
}
