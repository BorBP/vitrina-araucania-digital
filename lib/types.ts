export type Role = "cliente" | "vendedor" | "admin";
export type Profile = { id: string; name: string; role: Role };
export type Category = {
  id: string;
  slug: string;
  name: string;
  description: string;
  color: string;
};
export type LocalOrigin = "ex_locatario_mercado" | "artesano_regional";
export type Seller = {
  id: string;
  user_id: string;
  name: string;
  artisan: string;
  commune: string;
  story: string;
  image: string;
  featured: boolean;
  origen: LocalOrigin;
  local_number: number;
  historical_stall: number | null;
  sector: string;
  is_demo: boolean;
};
export const isHistoric = (seller: Pick<Seller, "origen">) =>
  seller.origen === "ex_locatario_mercado";
export type Product = {
  id: string;
  seller_id: string;
  category_id: string;
  slug: string;
  name: string;
  description: string;
  material: string;
  price: number;
  reference_price: number | null;
  stock: number;
  image: string;
  active: boolean;
  model_url: string | null;
  seller: Seller;
  category: Category;
  images: string[];
  weekly_buyers: number;
  recent_sales: number;
  recent_rating: number;
  rating_count: number;
};
export type ProductInput = Pick<
  Product,
  | "name"
  | "description"
  | "category_id"
  | "material"
  | "price"
  | "stock"
  | "image"
  | "active"
>;
export type Interaction = {
  user_id: string;
  product_id: string;
  kind: "view" | "add_to_cart" | "purchase";
  created_at: string;
};
export type EventKind =
  | "view"
  | "add_to_cart"
  | "purchase"
  | "rec_click"
  | "rec_impression"
  | "visit";
export type Event = {
  session_id: string;
  user_id: string | null;
  product_id: string | null;
  kind: EventKind;
  created_at: string;
};
export type OrderStatus = "paid" | "preparing" | "completed";
export type Order = {
  id: string;
  user_id: string;
  seller_id: string;
  session_id: string;
  delivery: "pickup" | "shipping";
  shipping_address: string | null;
  subtotal: number;
  shipping_fee: number;
  commission: number;
  total: number;
  status: OrderStatus;
  created_at: string;
  items: OrderItem[];
};
export type OrderItem = {
  product_id: string;
  name: string;
  quantity: number;
  unit_price: number;
};
export type Scores = {
  content: number;
  collaborative: number;
  popularity: number;
  total: number;
};
export type Recommendation = { product: Product; scores: Scores };
export type Catalog = {
  products: Product[];
  sellers: Seller[];
  categories: Category[];
};
export type CartLine = { product: Product; quantity: number };
export type Checkout = {
  items: { product_id: string; quantity: number; expected_price: number }[];
  delivery: Order["delivery"];
  address?: string;
  payment: "approved" | "declined";
  request_id: string;
};
export const SHIPPING_THRESHOLD = 45000;
export const SHIPPING_FEE = 3990;
export const clp = (value: number) =>
  new Intl.NumberFormat("es-CL", {
    style: "currency",
    currency: "CLP",
    maximumFractionDigits: 0,
  }).format(value);
