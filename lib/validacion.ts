// Validación de lo que llega a la API. Cada función recibe el cuerpo crudo y
// devuelve datos tipados, o lanza AppError con el código y el mensaje para el
// usuario. Sin HTTP: se prueba directo en tests/unit/validacion.test.ts.
import { CART_LIMITS } from "./comercio";
import { fail } from "./errors";
import type { Checkout, EventKind, OrderStatus, ProductInput } from "./types";

type Body = Record<string, unknown>;
export const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (value: unknown) =>
  typeof value === "string" && uuidPattern.test(value);
export const text = (input: unknown, max: number) =>
  typeof input === "string" ? input.trim().slice(0, max) : "";

export function parseCredentials(body: Body, action: string | undefined) {
  const email = text(body.email, 200).toLowerCase();
  const password = typeof body.password === "string" ? body.password : "";
  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    password.length < 8 ||
    password.length > 128
  )
    fail(400, "Revisa el correo y la contraseña.");
  if (action !== "signup" && action !== "login") fail(404, "Ruta desconocida.");
  const name = text(body.name, 100);
  if (action === "signup" && name.length < 2) fail(400, "Ingresa un nombre.");
  return { action: action as "signup" | "login", email, password, name };
}

const trackable = new Set([
  "visit",
  "view",
  "add_to_cart",
  "rec_click",
  "rec_impression",
]);
export function parseEvents(body: Body) {
  const events = Array.isArray(body.events) ? body.events : [body];
  if (events.length < 1 || events.length > 20)
    fail(400, "Cantidad de eventos inválida.");
  return events.map((event) => {
    const kind = text(event?.kind, 30);
    const product = text(event?.product_id, 40);
    if (
      !trackable.has(kind) ||
      (kind !== "visit" && !uuidPattern.test(product))
    )
      fail(400, "Evento inválido.");
    return {
      kind: kind as EventKind,
      productId: kind === "visit" ? null : product,
    };
  });
}

/** Ids de categoría con formato válido (la existencia la revisa la Tienda). */
export function parseInterests(body: Body) {
  const input = Array.isArray(body.categories) ? body.categories : [];
  if (input.length > 20 || input.some((id) => !isUuid(id)))
    fail(400, "Preferencias inválidas.");
  return [...new Set(input as string[])];
}

export function parseQuestion(body: Body) {
  const message = text(body.message, 350);
  if (message.length < 3) fail(400, "Cuéntanos qué estás buscando.");
  return message;
}

export function parseReview(body: Body) {
  const productId = text(body.product_id, 40);
  const rating = Number(body.rating);
  if (
    !uuidPattern.test(productId) ||
    !Number.isInteger(rating) ||
    rating < 1 ||
    rating > 5
  )
    fail(400, "Selecciona una valoración entre 1 y 5.");
  return { productId, rating };
}

export function parseCheckout(body: Body): Checkout {
  const input = body as unknown as Checkout;
  const validItems =
    Array.isArray(input.items) &&
    input.items.length >= 1 &&
    input.items.length <= CART_LIMITS.lines &&
    input.items.every(
      (i) =>
        i &&
        isUuid(i.product_id) &&
        Number.isInteger(i.quantity) &&
        i.quantity > 0 &&
        i.quantity <= CART_LIMITS.unitsPerItem &&
        Number.isInteger(i.expected_price) &&
        i.expected_price > 0 &&
        i.expected_price <= 10_000_000,
    );
  const valid =
    validItems &&
    new Set(input.items.map((i) => i.product_id)).size === input.items.length &&
    isUuid(input.request_id) &&
    ["pickup", "shipping"].includes(input.delivery) &&
    (input.delivery !== "shipping" ||
      (typeof input.address === "string" &&
        input.address.trim().length >= 8 &&
        input.address.length <= 250));
  if (!valid) fail(400, "Revisa tu carrito y los datos de entrega.");
  if (input.payment === "declined")
    fail(402, "Pago simulado rechazado. Puedes volver a intentar.");
  if (input.payment !== "approved") fail(400, "Selecciona el pago de prueba.");
  return input;
}

export function parseDescriptionRequest(body: Body) {
  const name = text(body.name, 120);
  const material = text(body.material, 100);
  if (!name || !material) fail(400, "Escribe un nombre y un material.");
  return { name, material, detail: text(body.detail, 350) };
}

export function parseStatusChange(body: Body) {
  const id = text(body.id, 40);
  const status = text(body.status, 20);
  if (!uuidPattern.test(id) || !["preparing", "completed"].includes(status))
    fail(400, "Estado inválido.");
  return { id, status: status as OrderStatus };
}

const DEFAULT_IMAGE = "/fotos/rubro-ceramica.webp";

/** Archivar una pieza, o crearla/editarla con sus datos validados. */
export function parseProductChange(
  body: Body,
  isAllowedImage: (url: string) => boolean,
):
  | { kind: "archive"; id: string }
  | { kind: "save"; id?: string; input: ProductInput; expectedStock?: number } {
  const id = text(body.id, 40);
  if (id && !uuidPattern.test(id)) fail(400, "Producto inválido.");
  if (body.archive === true && id) return { kind: "archive", id };
  const input: ProductInput = {
    name: text(body.name, 120),
    description: text(body.description, 3000),
    material: text(body.material, 100),
    category_id: text(body.category_id, 40),
    price: Number(body.price),
    stock: Number(body.stock),
    image:
      typeof body.image === "string" && body.image ? body.image : DEFAULT_IMAGE,
    active: body.active !== false,
  };
  if (
    !input.name ||
    !input.description ||
    !input.material ||
    !uuidPattern.test(input.category_id) ||
    !Number.isInteger(input.price) ||
    input.price < 1 ||
    input.price > 10_000_000 ||
    !Number.isInteger(input.stock) ||
    input.stock < 0 ||
    input.stock > 100_000 ||
    !isAllowedImage(input.image)
  )
    fail(400, "Completa los datos y revisa el precio, el stock y la imagen.");
  return {
    kind: "save",
    id: id || undefined,
    input,
    expectedStock:
      typeof body.expected_stock === "number" ? body.expected_stock : undefined,
  };
}

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"];
/** Límite total de petición multipart para fotos de hasta 3 MiB (+128 KiB de cabeceras). */
const MAX_UPLOAD_REQUEST_BYTES = 3 * 1024 * 1024 + 131_072;

/** Verifica que la cabecera Origin (cuando existe) sea válida y coincida con el host actual. */
export function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return;
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    fail(403, "Origen inválido.");
  }
  const forwarded = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();
  const expectedHost =
    forwarded || request.headers.get("host") || new URL(request.url).host;
  if (originHost !== expectedHost) fail(403, "Origen inválido.");
}

/** Rechaza subidas sobredimensionadas antes de leer el cuerpo multipart en memoria. */
export function assertUploadContentLength(request: Request) {
  const raw = request.headers.get("content-length");
  if (!raw) return;
  const length = Number(raw);
  if (Number.isFinite(length) && length > MAX_UPLOAD_REQUEST_BYTES)
    fail(413, "Sube una foto JPG, PNG, WebP o AVIF de hasta 3 MB.");
}

/** Revisa que el archivo sea de verdad la imagen que dice ser (bytes mágicos). */
export function imageMatchesType(bytes: Buffer, kind: string) {
  if (kind === "jpeg")
    return bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  if (kind === "png")
    return bytes
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (kind === "webp")
    return (
      bytes.toString("ascii", 0, 4) === "RIFF" &&
      bytes.toString("ascii", 8, 12) === "WEBP"
    );
  const brand = bytes.toString("ascii", 4, 12);
  return brand === "ftypavif" || brand === "ftypavis";
}

export async function parseUpload(file: FormDataEntryValue | null) {
  if (
    !(file instanceof File) ||
    !IMAGE_TYPES.includes(file.type) ||
    file.size < 1 ||
    file.size > 3 * 1024 * 1024
  )
    fail(400, "Sube una foto JPG, PNG, WebP o AVIF de hasta 3 MB.");
  const image = file as File;
  const bytes = Buffer.from(await image.arrayBuffer());
  const kind = image.type.split("/")[1];
  if (!imageMatchesType(bytes, kind))
    fail(400, "El contenido del archivo no corresponde al formato indicado.");
  return { bytes, mime: image.type, extension: kind };
}
