import type {
  Catalog,
  Category,
  Checkout,
  Event,
  EventKind,
  Order,
  OrderStatus,
  Product,
  ProductInput,
  Profile,
  Recommendation,
  Seller,
} from "../types";

/** Lo mínimo que la Tienda necesita de las cookies de la petición. */
export type CookieJar = {
  get(name: string): { value: string } | undefined;
  getAll(): { name: string; value: string }[];
  set(name: string, value: string, options?: Record<string, unknown>): void;
  delete(name: string): void;
};

/**
 * La Tienda: todo lo que la API necesita leer o cambiar.
 * Tiene dos adaptadores: Supabase (producción) y en memoria (modo demo y
 * pruebas). La API nunca pregunta en qué modo está.
 *
 * Los errores de negocio se lanzan como AppError con su código HTTP
 * (403 sin permiso, 404 no existe, 409 conflicto de stock, precio o estado).
 */
export interface Store {
  readonly mode: "supabase" | "demo";

  // Sesión
  currentUser(): Promise<Profile | null>;
  /** Devuelve null si el correo o la contraseña no coinciden. */
  login(email: string, password: string): Promise<Profile | null>;
  /** Devuelve null si el correo ya existe o no se puede registrar. */
  signup(
    name: string,
    email: string,
    password: string,
  ): Promise<{ role: Profile["role"]; confirmation: boolean } | null>;
  logout(): Promise<void>;

  // Catálogo (solo piezas activas)
  catalog(): Promise<Catalog>;
  /** Solo las categorías: para validar sin traer el catálogo entero. */
  categories(): Promise<Category[]>;
  /** Agrega el modelo 3D de realidad aumentada a una pieza del catálogo. */
  withModel(product: Product): Promise<Product>;
  /** Ranking híbrido 50/30/20 para el usuario y sus intereses. */
  recommendations(
    user: Profile | null,
    interests: string[],
    catalog: Catalog,
  ): Promise<Recommendation[]>;
  /** Ids de las piezas que también compraron quienes compraron esta. */
  coPurchases(product: Product, catalog: Catalog): Promise<string[]>;
  isAllowedImage(url: string): boolean;

  // Cliente
  savedInterests(user: Profile): Promise<string[]>;
  saveInterests(user: Profile, categoryIds: string[]): Promise<void>;
  track(
    session: string,
    user: Profile | null,
    kind: EventKind,
    productId: string | null,
  ): Promise<void>;
  checkout(user: Profile, session: string, input: Checkout): Promise<Order[]>;
  rate(user: Profile, productId: string, rating: number): Promise<void>;
  ordersOf(
    filter: { user_id: string } | { seller_id: string },
  ): Promise<Order[]>;

  // Vendedor
  sellerOf(user: Profile): Promise<Seller | null>;
  /** Piezas del local, incluidas las archivadas, y las categorías. */
  sellerWorkspace(
    seller: Seller,
  ): Promise<{ products: Product[]; categories: Category[] }>;
  setOrderStatus(
    seller: Seller,
    orderId: string,
    status: OrderStatus,
  ): Promise<void>;
  archiveProduct(seller: Seller, productId: string): Promise<void>;
  /** Crea (sin id) o actualiza una pieza. expectedStock evita pisar ventas. */
  saveProduct(
    seller: Seller,
    change: { id?: string; input: ProductInput; expectedStock?: number },
  ): Promise<void>;
  uploadMedia(
    user: Profile,
    bytes: Buffer,
    mime: string,
    extension: string,
  ): Promise<string>;

  // Administración
  adminData(sinceIso: string): Promise<{
    events: Event[];
    orders: Order[];
    sellers: Pick<Seller, "id" | "origen">[];
  }>;
}

/** Imágenes de la semilla que siempre son válidas. */
export const bundledImage = (url: string) =>
  /^\/fotos\/[a-z0-9-]+\.webp$/i.test(url) ||
  /^\/art\/[a-z0-9-]+\.svg$/i.test(url);

/** Slug base de una pieza nueva (se le agrega un sufijo único). */
export const slugify = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "pieza";
