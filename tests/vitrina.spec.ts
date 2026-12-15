import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import type { Product, Recommendation } from "../lib/types";

const capture = process.env.VITRINA_CAPTURES === "1";
const supabase = process.env.VITRINA_TEST_SUPABASE === "1";
const folder = "docs/capturas";

async function screenshot(page: Page, name: string, scroll = 0) {
  if (!capture) return;
  await mkdir(folder, { recursive: true });
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate((top) => scrollTo({ top, behavior: "instant" }), scroll);
  const broken = await page.evaluate(async () => {
    const visible = [...document.images].filter((image) => {
      const rect = image.getBoundingClientRect();
      return (
        rect.width > 0 &&
        rect.height > 0 &&
        rect.bottom > 0 &&
        rect.top < innerHeight
      );
    });
    await Promise.allSettled(visible.map((image) => image.decode()));
    return visible
      .filter((image) => !image.naturalWidth)
      .map((image) => image.currentSrc);
  });
  expect(broken).toEqual([]);
  await page.screenshot({
    path: folder + "/" + name + ".png",
    animations: "disabled",
  });
}
async function login(
  page: Page,
  role: "cliente" | "vendedor" | "admin",
  next = "",
) {
  await page.goto("/acceso" + (next ? "?next=" + next : ""));
  await page.getByLabel("Correo electrónico").fill(role + "@vitrina.example");
  await page.getByLabel("Contraseña").fill("AraucaniaDemo26!");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(
    role === "cliente"
      ? next || "/pedidos"
      : role === "vendedor"
        ? "/vendedor"
        : "/admin",
  );
}
async function product(page: Page, slug: string): Promise<Product> {
  const response = await page.request.get("/api/products/" + slug);
  expect(response.ok()).toBeTruthy();
  return (await response.json()).product;
}

test("portada, búsqueda y pantalla móvil", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Rubros del Mercado" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Más populares" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Locales con historia" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Recomendado para ti" }),
  ).toBeVisible();
  await expect(page.getByText("Modo demo", { exact: true })).toHaveCount(
    supabase ? 0 : 1,
  );
  await screenshot(page, "home");
  const search = page.getByRole("search");
  await search.getByLabel("Buscar en la vitrina").fill("Bufanda Bruma");
  await search.getByRole("button", { name: "Buscar", exact: true }).click();
  await expect(page.getByText("1 pieza encontrada")).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Rubros del Mercado" }),
  ).toBeVisible();
  await expect(page.getByRole("search")).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await screenshot(page, "movil");
});

test("portada descarga solo la foto que corresponde al ancho de pantalla", async ({
  page,
}) => {
  const photos: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/fotos/portada-")) photos.push(pathname);
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/", { waitUntil: "networkidle" });

  expect(photos).toEqual(["/fotos/portada-mercado-800.webp"]);

  // Sale de la página para que el cambio de ancho no dispare otra descarga.
  await page.goto("about:blank");
  await page.setViewportSize({ width: 1366, height: 768 });
  photos.length = 0;
  await page.goto("/", { waitUntil: "networkidle" });
  expect(photos).toEqual(["/fotos/portada-mercado.webp"]);
});

test("catálogo con filtros, galería y ficha del local", async ({ page }) => {
  await page.goto("/catalogo");
  await expect(page.getByText("60 piezas encontradas")).toBeVisible();
  const filters = page.locator(".catalog-filter");
  await filters.getByLabel("Buscar").fill("Bufanda");
  await filters
    .getByLabel("Categoría")
    .selectOption({ label: "Textiles y lana" });
  await filters.getByLabel("Material").selectOption({ label: "Lana de oveja" });
  await filters.getByLabel("Comuna").selectOption({ label: "Temuco" });
  await filters
    .getByRole("combobox", { name: "Local", exact: true })
    .selectOption({ label: "Hebra del Bosque" });
  await filters.getByLabel("Hasta ($)").fill("20000");
  await filters
    .getByLabel("Pasillo")
    .selectOption({ label: "Textiles y lana" });
  await filters
    .getByRole("checkbox", { name: "Locatarios del Mercado" })
    .check();
  await filters.getByRole("button", { name: "Aplicar filtros" }).click();
  await expect(page.getByText("1 pieza encontrada")).toBeVisible();
  await expect(filters.getByLabel("Categoría")).toHaveValue("textiles");
  await expect(
    page.getByRole("link", { name: "Bufanda Bruma", exact: true }).first(),
  ).toBeVisible();

  await page.goto("/producto/jarron-volcan");
  await expect(
    page.getByRole("heading", { name: "Jarrón Volcán" }),
  ).toBeVisible();
  await expect(page.getByText("Quedan 3 unidades")).toBeVisible();
  await expect(
    page.getByText("4 personas compraron esta pieza en los últimos 7 días"),
  ).toBeVisible();
  await expect(page.getByText("Precio de referencia")).toContainText("29.900");
  await expect(page.getByRole("heading", { name: "Similares" })).toBeVisible();
  const coPurchases = page.locator("section").filter({
    has: page.getByRole("heading", { name: "Quienes compraron esto también…" }),
  });
  await expect(coPurchases.locator(".piece-title")).toHaveText([
    "Tazón Calafate",
    "Cuenco Orilla",
  ]);
  await expect(
    page.getByText("Locatario histórico del Mercado", { exact: false }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Ver foto 2" }).click();
  await expect(page.locator(".gallery-main")).toHaveAttribute("src", /detalle/);
  await page.getByRole("button", { name: "Ver foto 1" }).click();
  const recommendations = page.getByRole("heading", {
    name: "Recomendado para ti",
  });
  await expect(recommendations).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Ver en tu espacio" }),
  ).toBeVisible();
  await screenshot(page, "producto", 194);
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  await page.getByRole("button", { name: "Ver en tu espacio" }).click();
  const dialog = page.getByRole("dialog", {
    name: "Jarrón Volcán en tu espacio",
  });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator(".model-stage")).toHaveAttribute(
    "data-state",
    "ready",
  );
  await expect(dialog.locator("model-viewer")).toHaveJSProperty("loaded", true);
  await screenshot(page, "ra");
  await dialog
    .getByRole("button", { name: "Cerrar vista de realidad aumentada" })
    .click();
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "Compartir" }).click();
  await expect(page.getByRole("link", { name: "WhatsApp" })).toHaveAttribute(
    "href",
    /wa\.me/,
  );
  await expect(page.getByRole("link", { name: "Facebook" })).toHaveAttribute(
    "href",
    /facebook\.com/,
  );
  await expect(
    page.getByRole("link", { name: "X", exact: true }),
  ).toHaveAttribute("href", /intent\/tweet/);
});

test("intereses, KNN con datos y asistente sin clave", async ({ page }) => {
  await page.goto("/preferencias");
  const guest = (await (
    await page.request.get("/api/recommendations")
  ).json()) as Recommendation[];
  expect(
    guest.every((r) => r.scores.content === 0 && r.scores.collaborative === 0),
  ).toBeTruthy();
  await page.getByRole("button", { name: /Textiles y lana/ }).click();

  await page.getByRole("button", { name: "Guardar intereses" }).click();
  await expect(page).toHaveURL("/");
  const preference = (await (
    await page.request.get("/api/recommendations")
  ).json()) as Recommendation[];
  expect(preference[0].product.category.slug).toBe("textiles");
  expect(preference[0].scores.content).toBeCloseTo(0.65);
  await login(page, "cliente");
  const personalized = (await (
    await page.request.get("/api/recommendations")
  ).json()) as Recommendation[];
  expect(personalized.some((r) => r.scores.collaborative > 0)).toBeTruthy();
  for (const { scores } of personalized) {
    expect(
      Object.values(scores).every((value) => value >= 0 && value <= 1),
    ).toBeTruthy();
    expect(scores.total).toBeCloseTo(
      0.5 * scores.content +
        0.3 * scores.collaborative +
        0.2 * scores.popularity,
      8,
    );
  }
  await page.goto("/");
  const explanation = page.locator(".explain").first();
  await explanation.locator("summary").click();
  await expect(explanation.getByText("Afinidad con usuarios")).toBeVisible();
  await page
    .getByRole("heading", { name: "Recomendado para ti" })
    .evaluate((el) => el.scrollIntoView({ block: "start" }));

  await page.evaluate(() => window.scrollTo(0, 0));
  await page
    .getByRole("button", { name: "Abrir asistente de compras" })
    .click();
  await page
    .getByRole("button", { name: "Busco un regalo de lana bajo $20.000" })
    .click();
  await expect(
    page.locator(".chat-turn").getByText("Búsqueda en el catálogo"),
  ).toBeVisible();
  const response = await page.request.post("/api/assistant", {
    data: { message: "Busco un regalo de lana bajo $20.000" },
  });
  const suggested = (await response.json()).products as Product[];
  expect(suggested.length).toBeGreaterThan(0);
  expect(
    suggested.every(
      (p) => p.price <= 20_000 && p.material.toLowerCase().includes("lana"),
    ),
  ).toBeTruthy();
  await page.evaluate(() => window.scrollTo(0, 0));
  await screenshot(page, "asistente");
});

test("pasillos, filtro de locatarios históricos y ficha del local", async ({
  page,
}) => {
  await page.goto("/locales");
  await expect(page.locator(".local-card")).toHaveCount(12);
  await page.getByRole("checkbox", { name: "Locatarios del Mercado" }).click();
  await expect(
    page.getByRole("checkbox", { name: "Locatarios del Mercado" }),
  ).toBeChecked();
  await expect(page.locator(".local-card")).toHaveCount(6);
  await expect(
    page.getByText(
      "Los locales de muestra, sus números y sus relatos son ficticios.",
      { exact: false },
    ),
  ).toBeVisible();
  await screenshot(page, "locales", 102);
  await page.getByLabel("Pasillo").selectOption({ label: "Textiles y lana" });
  await expect(page.locator(".local-card")).toHaveCount(1);
  await page
    .getByRole("link", { name: "Entrar al local", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Hebra del Bosque" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Piezas del local" }),
  ).toBeVisible();
  await expect(page.getByText(/abrió en 1985 en el puesto 34/)).toBeVisible();
  await screenshot(page, "local", 102);
});

test("registro, onboarding y nuevo acceso de cliente", async ({ page }) => {
  const email = "registro-" + randomUUID() + "@example.com";
  const password = "RegistroDePrueba26!";
  await page.goto("/acceso");
  await page.getByRole("button", { name: "Crear una cuenta" }).click();
  await page.getByLabel("Tu nombre").fill("Persona de prueba");
  await page.getByLabel("Correo electrónico").fill(email);
  await page.getByLabel("Contraseña").fill(password);
  await page.getByRole("button", { name: "Crear cuenta", exact: true }).click();
  await expect(page).toHaveURL("/preferencias?registro=1");
  await page.getByRole("button", { name: /Cerámica/ }).click();
  await page.getByRole("button", { name: "Guardar intereses" }).click();
  await expect(page).toHaveURL("/");
  await page
    .getByRole("button", { name: "Cerrar sesión de Persona de prueba" })
    .click();
  await expect(
    page.getByRole("link", { name: "Iniciar sesión" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Iniciar sesión" }).click();
  await page.getByLabel("Correo electrónico").fill(email);
  await page.getByLabel("Contraseña").fill(password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL("/pedidos");
  await page.goto("/preferencias");
  await expect(page.getByRole("button", { name: /Cerámica/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("carrito multivendedor, rechazos, pago, stock e idempotencia", async ({
  page,
}) => {
  const p = await product(page, "manta-pewen");
  await page.goto("/producto/manta-pewen");
  await page.getByRole("button", { name: "Agregar al carrito" }).click();
  await page.goto("/producto/jarron-volcan");
  await page.getByRole("button", { name: "Agregar al carrito" }).click();
  await page.getByRole("link", { name: /Carrito, 2 productos/ }).click();
  await expect(
    page.getByRole("heading", { name: "Hebra del Bosque" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Arcilla del Lago" }),
  ).toBeVisible();
  await expect(
    page.getByRole("progressbar", { name: "Avance para despacho gratis" }),
  ).toHaveCount(2);

  await page.getByRole("link", { name: "Continuar al pago" }).click();
  await login(page, "cliente", "/checkout");
  await page.getByRole("radio", { name: /Despacho/ }).check();
  await page
    .getByLabel("Dirección y comuna")
    .fill("Dirección ficticia 123, Temuco");
  await page.getByRole("button", { name: "Continuar al pago" }).click();
  await expect(page.getByText("Stablecoin · Próximamente")).toBeVisible();
  await page.getByLabel("Resultado de prueba").selectOption("declined");
  await page.getByRole("button", { name: "Revisar pedido" }).click();
  await page.getByRole("button", { name: "Simular pago" }).click();
  await expect(page.getByText(/Pago simulado rechazado/)).toBeVisible();
  expect((await product(page, "manta-pewen")).stock).toBe(p.stock);
  const mismatch = await page.request.post("/api/checkout", {
    data: {
      request_id: randomUUID(),
      delivery: "pickup",
      payment: "approved",
      items: [{ product_id: p.id, quantity: 1, expected_price: p.price - 1 }],
    },
  });
  expect(mismatch.status()).toBe(409);
  expect((await mismatch.json()).error).toContain("El precio cambió");
  expect((await product(page, "manta-pewen")).stock).toBe(p.stock);
  await page.getByRole("button", { name: "Volver al pago" }).click();
  await page.getByLabel("Resultado de prueba").selectOption("approved");
  await page.getByRole("button", { name: "Revisar pedido" }).click();
  await expect(
    page.getByRole("heading", { name: "3. Revisa tu pedido" }),
  ).toBeVisible();
  await screenshot(page, "checkout");

  const requested = page.waitForRequest(
    (request) =>
      request.url().endsWith("/api/checkout") && request.method() === "POST",
  );
  await page.getByRole("button", { name: "Simular pago" }).click();
  const request = await requested;
  await expect(
    page.getByRole("heading", { name: "¡Pedido confirmado!" }),
  ).toBeVisible();
  await expect(page.getByText(/2 pedidos de prueba/)).toBeVisible();
  const repeat = await page.request.post("/api/checkout", {
    data: request.postDataJSON(),
    headers: { "x-vitrina-session": request.headers()["x-vitrina-session"] },
  });
  expect(repeat.status()).toBe(201);
  expect((await repeat.json()).length).toBe(2);
  expect((await product(page, "manta-pewen")).stock).toBe(p.stock - 1);

  await page.getByRole("link", { name: "Ver mis pedidos" }).click();
  const review = page
    .locator(".order-item")
    .filter({ hasText: "Manta Pewén" })
    .first();
  await review.getByText("Valorar", { exact: true }).click();
  await review.getByRole("button", { name: "Guardar valoración" }).click();
  await expect(review.getByText("Valoración guardada.")).toBeVisible();
  expect((await page.request.get("/api/admin")).status()).toBe(403);
  expect((await page.request.get("/api/seller")).status()).toBe(403);
});

test("vendedor edita stock, usa Storage y gestiona pedidos", async ({
  page,
}) => {
  expect((await page.request.get("/api/seller")).status()).toBe(401);
  await login(page, "vendedor");
  await expect(
    page.getByRole("heading", { name: "Productos de tu local" }),
  ).toBeVisible();
  await screenshot(page, "vendedor");
  const photo = await page.locator(".table-product img").first().screenshot();
  await page.getByRole("button", { name: "Nuevo producto" }).click();
  const name = "Pieza de revisión " + randomUUID().slice(0, 6);
  await page.getByLabel("Nombre de la pieza").fill(name);
  await page.getByLabel("Material", { exact: true }).fill("Lana de oveja");
  await page.getByLabel("Categoría").selectOption({ label: "Textiles y lana" });
  await page.getByLabel("Precio ($)").fill("20000");
  await page.getByLabel("Stock", { exact: true }).fill("4");
  await page.getByLabel("Foto principal").setInputFiles({
    name: "muestra.png",
    mimeType: "image/png",
    buffer: photo,
  });
  await expect(
    page.getByAltText("Vista previa de la foto del producto"),
  ).toHaveAttribute("src", supabase ? /storage\/v1/ : /^data:image/);
  await page.getByRole("button", { name: "Generar descripción" }).click();
  await expect(page.getByLabel("Descripción", { exact: true })).toHaveValue(
    new RegExp(name),
  );

  await page.getByRole("button", { name: "Guardar producto" }).click();
  const row = page.getByRole("row").filter({ hasText: name });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Editar " + name }).click();
  await page.getByLabel("Stock", { exact: true }).fill("9");
  await page.getByLabel("Precio ($)").fill("15000");
  await page.getByRole("button", { name: "Guardar producto" }).click();
  await expect(row.getByRole("cell", { name: "9", exact: true })).toBeVisible();
  const result = await (
    await page.request.get("/api/catalog?q=" + encodeURIComponent(name))
  ).json();
  expect(result.products[0].reference_price).toBe(20_000);
  const other = await product(page, "jarron-volcan");
  const blocked = await page.request.post("/api/seller/products", {
    data: { id: other.id, archive: true },
  });
  expect(blocked.status()).toBe(404);
  await row.getByRole("button", { name: "Archivar " + name }).click();
  await expect(row.getByText("Archivado")).toBeVisible();
  expect(
    (
      await (
        await page.request.get("/api/catalog?q=" + encodeURIComponent(name))
      ).json()
    ).products,
  ).toHaveLength(0);
  await page.getByRole("button", { name: "Pedidos", exact: true }).click();
  await page.getByRole("button", { name: "Preparar pedido" }).first().click();
  await expect(page.getByText("En preparación").first()).toBeVisible();
  await page.getByRole("button", { name: "Ventas", exact: true }).click();
  await expect(page.getByText("Comisión de la vitrina")).toBeVisible();
});

test("administración, KPI, k-means y privacidad", async ({ page }) => {
  await login(page, "admin");
  await expect(
    page.getByRole("heading", { name: "Panel de administración" }),
  ).toBeVisible();
  for (const label of [
    "Locatarios reactivados digitalmente",
    "Conversión",
    "Abandono de carrito",
    "CTR de recomendaciones",
    "Ticket promedio",
    "Comisión acumulada",
  ]) {
    await expect(page.getByText(label, { exact: true })).toBeVisible();
  }
  await expect(
    page.getByRole("heading", { name: "Segmentos de clientes" }),
  ).toBeVisible();
  await expect(page.getByText("Mayor valor relativo")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Ventas diarias" }),
  ).toBeVisible();
  await screenshot(page, "admin", 145);
  expect((await page.request.get("/api/seller")).status()).toBe(403);
  await page.getByRole("link", { name: "Privacidad", exact: true }).click();
  await expect(page.getByText(/Ley 19\.628/)).toBeVisible();
});

test("compra completa solo con teclado y sin desborde en 390 px", async ({
  page,
}) => {
  async function tabTo(
    check: () => Promise<boolean>,
    limit = 80,
    label = "elemento esperado",
  ) {
    for (let i = 0; i < limit; i++) {
      await page.keyboard.press("Tab");
      if (await check()) return;
    }
    throw new Error("No se alcanzó con Tab: " + label);
  }

  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of ["/", "/catalogo", "/producto/jarron-volcan"]) {
    await page.goto(route);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      route,
    ).toBeLessThanOrEqual(390);
  }

  await tabTo(
    () =>
      page.evaluate(
        () =>
          document.activeElement?.tagName === "BUTTON" &&
          (document.activeElement.textContent ?? "").includes(
            "Agregar al carrito",
          ),
      ),
    60,
    "Agregar al carrito",
  );
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("link", { name: /Carrito, 1 productos/ }),
  ).toBeVisible();

  await page.getByRole("link", { name: /Carrito, 1 productos/ }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/carrito");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);

  await tabTo(
    () =>
      page.evaluate(
        () => document.activeElement?.getAttribute("href") === "/checkout",
      ),
    40,
    "Continuar al pago",
  );
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/checkout");

  await tabTo(
    () =>
      page.evaluate(
        () =>
          document.activeElement?.getAttribute("href") ===
          "/acceso?next=/checkout",
      ),
    40,
    "Ir al acceso",
  );
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/acceso?next=/checkout");

  await tabTo(
    () =>
      page.evaluate(
        () =>
          document.activeElement?.getAttribute("type") === "email" ||
          document.activeElement?.getAttribute("autocomplete") === "email",
      ),
    40,
    "Correo electrónico",
  );
  await page.keyboard.type("cliente@vitrina.example");
  await page.keyboard.press("Tab");
  await page.keyboard.type("AraucaniaDemo26!");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/checkout");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);

  await tabTo(
    () =>
      page.evaluate(
        () =>
          document.activeElement?.tagName === "BUTTON" &&
          (document.activeElement.textContent ?? "").includes(
            "Continuar al pago",
          ),
      ),
    40,
    "Continuar al pago (paso 1)",
  );
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { name: "2. Pago de prueba" }),
  ).toBeVisible();

  await tabTo(
    () =>
      page.evaluate(
        () =>
          document.activeElement?.tagName === "BUTTON" &&
          (document.activeElement.textContent ?? "").includes("Revisar pedido"),
      ),
    20,
    "Revisar pedido",
  );
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { name: "3. Revisa tu pedido" }),
  ).toBeVisible();

  await tabTo(
    () =>
      page.evaluate(
        () =>
          document.activeElement?.tagName === "BUTTON" &&
          (document.activeElement.textContent ?? "").includes("Simular pago"),
      ),
    20,
    "Simular pago",
  );
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { name: "¡Pedido confirmado!" }),
  ).toBeVisible();
});
