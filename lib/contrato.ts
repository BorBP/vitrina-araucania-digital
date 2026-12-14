// Contrato entre la API y las pantallas: la forma de cada respuesta y de cada
// cuerpo, escrita una sola vez. La API la cumple con `satisfies` y las
// pantallas la reciben a través de `rutas`, así que un campo renombrado es un
// error de compilación y no una pantalla vacía.
import type { Analytics } from "./algorithms";
import type {
  Category,
  Checkout,
  EventKind,
  Order,
  OrderStatus,
  Product,
  Profile,
  Recommendation,
  Role,
  Seller,
} from "./types";

export type MeResponse = {
  user: Profile | null;
  demo: boolean;
  demoNotice: boolean;
};
export type HomeResponse = {
  categories: Category[];
  sellers: Seller[];
  popular: Product[];
  recommended: Recommendation[];
};
export type LocalesResponse = { locales: Seller[]; sectors: string[] };
export type LocalResponse = { seller: Seller; products: Product[] };
export type CatalogResponse = {
  products: Product[];
  categories: Category[];
  sellers: Seller[];
  materials: string[];
};
export type ProductDetail = {
  product: Product;
  similar: Product[];
  recommended: Recommendation[];
  alsoBought: Product[];
};
export type InterestsResponse = { saved: string[]; categories: Category[] };
export type SellerResponse = {
  seller: Seller;
  products: Product[];
  categories: Category[];
  orders: Order[];
};
export type AuthResponse = { role: Role; confirmation?: boolean };
export type AssistantResponse = {
  answer: string;
  products: Product[];
  source: string;
};
export type DescriptionResponse = { answer: string; source: string };
export type MediaResponse = { url: string };
export type Ok = { ok: true };
export type ErrorResponse = { error: string };

export type Credentials = { email: string; password: string; name?: string };
export type ProductChange = {
  id?: string;
  archive?: boolean;
  name?: string;
  description?: string;
  material?: string;
  category_id?: string;
  price?: number;
  stock?: number;
  expected_stock?: number;
  image?: string;
  active?: boolean;
};

declare const ruta: unique symbol;
/** Ruta de la API que recuerda el tipo de su respuesta y de su cuerpo (POST). */
export type Ruta<Res, Body = never> = string & {
  readonly [ruta]: { res: Res; body: Body };
};
const r = <Res, Body = never>(path: string) => path as Ruta<Res, Body>;
const query = (params?: string) => (params ? "?" + params : "");

export const rutas = {
  // Lectura (GET)
  me: r<MeResponse>("me"),
  inicio: (cacheKey?: string) => r<HomeResponse>("home" + query(cacheKey)),
  locales: (params?: string) => r<LocalesResponse>("locales" + query(params)),
  local: (id: string) => r<LocalResponse>("locales/" + encodeURIComponent(id)),
  catalogo: (params?: string) => r<CatalogResponse>("catalog" + query(params)),
  ficha: (slug: string) =>
    r<ProductDetail>("products/" + encodeURIComponent(slug)),
  recomendaciones: r<Recommendation[]>("recommendations"),
  intereses: r<InterestsResponse>("interests"),
  pedidos: r<Order[]>("orders"),
  vendedor: r<SellerResponse>("seller"),
  admin: r<Analytics>("admin"),
  // Escritura (POST)
  login: r<AuthResponse, Credentials>("auth/login"),
  registro: r<AuthResponse, Credentials>("auth/signup"),
  logout: r<Ok, Record<string, never>>("auth/logout"),
  eventos: r<Ok, { kind: EventKind; product_id?: string }>("events"),
  guardarIntereses: r<Ok, { categories: string[] }>("interests"),
  asistente: r<AssistantResponse, { message: string }>("assistant"),
  valorar: r<Ok, { product_id: string; rating: number }>("reviews"),
  checkout: r<Order[], Checkout>("checkout"),
  descripcion: r<
    DescriptionResponse,
    { name: string; material: string; detail: string }
  >("seller/description"),
  subirFoto: r<MediaResponse, FormData>("seller/media"),
  guardarPieza: r<Ok, ProductChange>("seller/products"),
  estadoPedido: r<Ok, { id: string; status: OrderStatus }>("seller/orders"),
};
