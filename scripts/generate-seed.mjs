import { mkdirSync, writeFileSync } from "node:fs";

const categories = [
  ["textiles", "Textiles y lana", "Abrigo hecho a mano", "#e7c7a7"],
  ["plateria", "Platería mapuche", "Orfebrería en plata", "#e5d8b9"],
  ["ceramica", "Cerámica", "Tierra que toma forma", "#edcab5"],
  ["madera", "Madera", "Diseño de origen local", "#d5dfc8"],
  ["cuero", "Cuero", "Costuras y terminaciones a mano", "#efe0b0"],
  ["cesteria", "Cestería", "Fibras y tramas del sur", "#dedbc9"],
  ["instrumentos", "Instrumentos", "Música y oficio", "#e9c6ac"],
  ["recuerdos", "Recuerdos", "Pequeñas piezas de la región", "#d9e1d1"],
].map(([slug, name, description, color], i) => ({
  id: id(1, i + 1),
  slug,
  name,
  description,
  color,
}));
const profiles = [
  [1, "Cliente Demo", "cliente@vitrina.example", "cliente"],
  [2, "Equipo Hebra del Bosque", "vendedor@vitrina.example", "vendedor"],
  [3, "Administración Demo", "admin@vitrina.example", "admin"],
  ...Array.from({ length: 11 }, (_, i) => [
    i + 4,
    "Equipo local de muestra " + (i + 2),
    "artesano" + (i + 2) + "@vitrina.example",
    "vendedor",
  ]),
  ...Array.from({ length: 24 }, (_, i) => [
    i + 20,
    "Cliente de muestra " + (i + 2),
    "cliente" + (i + 2) + "@vitrina.example",
    "cliente",
  ]),
].map(([n, name, email, role]) => ({ id: id(2, n), name, email, role }));
const artisanRows = [
  [
    "Hebra del Bosque",
    "Temuco",
    "Este local de Temuco empezó con un telar familiar. Su vitrina reúne tejidos en pequeñas series y tonos inspirados en el bosque después de la lluvia.",
    0,
    "Lana de oveja",
    [
      "Manta Pewén",
      "Bufanda Bruma",
      "Gorro Nalca",
      "Cuello Bosque",
      "Chal Alerce",
    ],
  ],
  [
    "Arcilla del Lago",
    "Villarrica",
    "El equipo trabaja la arcilla en un taller cerca del lago. Sus formas y esmaltes recuerdan la orilla húmeda y la arena volcánica.",
    2,
    "Gres",
    [
      "Jarrón Volcán",
      "Tazón Calafate",
      "Cuenco Orilla",
      "Plato Trumao",
      "Florero Laguna",
    ],
  ],
  [
    "Plata de la Lluvia",
    "Nueva Imperial",
    "La orfebrería del local nace de aprendizajes de taller en Nueva Imperial. Sus piezas de plata se dibujan antes de tomar forma a mano.",
    1,
    "Plata 950",
    [
      "Aros Gota de Lluvia",
      "Colgante Canelo",
      "Anillo Río",
      "Pulsera Lucero",
      "Aros Rocío",
    ],
  ],
  [
    "Sur en Veta",
    "Pucón",
    "El taller selecciona madera recuperada y sigue la veta para dar forma a cada objeto. Sus piezas se pulen y terminan a mano en Pucón.",
    3,
    "Raulí recuperado",
    [
      "Tabla Veta Sur",
      "Bandeja Trancura",
      "Cuchara Larga",
      "Cuenco Anfibio",
      "Posavasos Coihue",
    ],
  ],
  [
    "Costura del Sur",
    "Curarrehue",
    "Patrones de corte sencillo y costuras a la vista distinguen sus piezas. El taller confecciona en series pequeñas para aprovechar cada retazo.",
    4,
    "Cuero vacuno",
    [
      "Billetera Trancura",
      "Monedero Cordillera",
      "Funda Canelo",
      "Cinturón de Taller",
      "Estuche de Cuero",
    ],
  ],
  [
    "Trama del Valle",
    "Angol",
    "Este local volvió a las tramas abiertas y los tonos de la tierra en sus piezas para el hogar. Combina fibras vegetales con terminaciones a mano.",
    5,
    "Junquillo",
    [
      "Cesta Budi",
      "Canasto Maitén",
      "Individual Valle",
      "Cesto Frutal",
      "Canasto Nido",
    ],
  ],
  [
    "Telar de Altura",
    "Lonquimay",
    "El taller teje en las tardes frías de la cordillera. El relieve de cada pieza refleja el ritmo con que se preparan y combinan las hebras.",
    0,
    "Lana merino",
    [
      "Chal Malalcahuello",
      "Manta Lonquimay",
      "Mitones Nieve",
      "Gorro Cordillera",
      "Bufanda Llaima",
    ],
  ],
  [
    "Barro y Río",
    "Padre Las Casas",
    "Cada hornada sirve para probar mezclas de arcilla y esmaltes. Las piezas conservan pequeñas marcas del trabajo a mano.",
    2,
    "Arcilla",
    [
      "Vasija Río Cautín",
      "Taza Ribera",
      "Botella Piedra",
      "Plato de Greda",
      "Cuenco Volcánico",
    ],
  ],
  [
    "Raíz de Plata",
    "Carahue",
    "En este taller se martilla, repuja y pule la plata. Algunos relieves se inspiran en los bordes del río Imperial.",
    1,
    "Plata 950",
    [
      "Aros Raíz",
      "Dije Huella",
      "Anillo Marea",
      "Brazalete Duna",
      "Aros Plata Viva",
    ],
  ],
  [
    "Manos del Toltén",
    "Pitrufquén",
    "El taller trabaja con recortes de madera de la zona. Transforma esa materia prima en utensilios, tallados y objetos para la mesa.",
    3,
    "Roble recuperado",
    [
      "Mortero Toltén",
      "Tabla Desayuno",
      "Cuenco Lento",
      "Bandeja Oval",
      "Set de Cucharas",
    ],
  ],
  [
    "Sonidos de Vilcún",
    "Vilcún",
    "El equipo talla y ensambla instrumentos pequeños. Cada pieza se prueba en el taller para ajustar su sonido.",
    6,
    "Madera y semillas",
    [
      "Sonajero Canelo",
      "Silbato de Madera",
      "Maraca del Bosque",
      "Par de Claves",
      "Sonajero de Viaje",
    ],
  ],
  [
    "Recuerdos del Lago",
    "Saavedra",
    "Este local crea recuerdos en series cortas. Sus motivos nacen de recorridos por la costa, el lago y las ferias de la región.",
    7,
    "Madera pintada",
    [
      "Imán Araucaria",
      "Colgante del Lago",
      "Miniatura del Sur",
      "Dúo de Recuerdos",
      "Marcador de Madera",
    ],
  ],
];
const historicalStalls = [34, 18, 22, 57, 71, 43];
const historicalYears = [1985, 1992, 1978, 1998, 2003, 1989];
const sellers = artisanRows.map(([name, commune, story, category], i) => {
  const historical_stall = historicalStalls[i] ?? null;
  return {
    id: id(3, i + 1),
    user_id: profiles[i === 0 ? 1 : i + 2].id,
    name,
    artisan: "Equipo del local",
    commune,
    story: historical_stall
      ? "En este relato ficticio, el local abrió en " +
        historicalYears[i] +
        " en el puesto " +
        historical_stall +
        " del Mercado de Temuco. " +
        story
      : story,
    image: "/fotos/local-" + (i + 1) + ".webp",
    featured: i < 6,
    origen: historical_stall ? "ex_locatario_mercado" : "artesano_regional",
    local_number: historical_stall ?? 101 + i,
    historical_stall,
    sector: categories[category].name,
    is_demo: true,
  };
});
const phrases = [
  "Tejido a mano en series pequeñas. Su textura suave y su trama visible traen el ritmo del telar a lo cotidiano.",
  "Trabajada y terminada a mano. Las leves variaciones de tono y textura son parte de cada pieza.",
  "Modelado a mano y cocido en el taller. El esmalte deja ver variaciones de la arcilla y del fuego.",
  "La veta de la madera da carácter a cada pieza. Lijado a mano para un tacto suave.",
  "Cortada y cosida en series pequeñas. Cada pieza conserva variaciones naturales en la textura del cuero.",
  "Hecho a mano con fibras vegetales. Su trama suma textura natural a los espacios de todos los días.",
  "Instrumento hecho y probado en el taller. Su forma y terminación conservan el carácter del material.",
  "Pieza pequeña hecha a mano con motivos de La Araucanía. Sus tonalidades pueden variar entre partidas.",
];
const products = artisanRows.flatMap(([, , , cat, material, names], s) =>
  names.map((name, j) => {
    const n = s * 5 + j + 1;
    const price = [
      32900, 18900, 14900, 21900, 42900, 26900, 13900, 11900, 15900, 24900,
      15900, 27900, 19900, 35900, 17900, 21900, 28900, 6900, 17900, 10900, 5900,
      4500, 6500, 10900, 7990, 18900, 25900, 7900, 14900, 21900,
    ][(n - 1) % 30];
    return {
      id: id(4, n),
      seller_id: sellers[s].id,
      category_id: categories[cat].id,
      slug: name
        .normalize("NFD")
        .replace(/\p{Diacritic}/gu, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-"),
      name,
      description: phrases[cat],
      material,
      price,
      reference_price:
        n === 6
          ? 29900
          : n % 7 === 0
            ? price + Math.round((price * 0.15) / 1000) * 1000
            : null,
      stock: j === 0 ? 3 : 6 + ((n * 7) % 16),
      image: "/fotos/pieza-" + n + ".webp",
      active: true,
      model_url: n === 6 ? "/modelos/jarron-volcan.glb" : null,
      images: [
        "/fotos/pieza-" + n + ".webp",
        "/fotos/pieza-" + n + "-detalle.webp",
      ],
    };
  }),
);
const days = (n) => new Date(Date.UTC(2026, 0, 1) - n * 86400000).toISOString();
const interactions = [],
  events = [],
  orders = [],
  reviews = [];
const jar = products[5];
const ceramicPairs = products.slice(6, 8);
let jarOrders = 0;
const customers = profiles.filter((p) => p.role === "cliente");
for (let i = 0; i < customers.length; i++) {
  const user = customers[i];
  const groups = i === 0 ? [0, 6, 5] : [i % 6, (i % 6) + 6, (i + 5) % 6];
  for (let j = 0; j < 4; j++) {
    const session = id(5, i * 4 + j + 1);
    const favorite = products[groups[j % 3] * 5 + ((i + j) % 4)];
    const age = favorite === jar ? 4 + ((i + j) % 3) : (i * 3 + j * 4) % 27;
    const event = (kind, product = null) =>
      events.push({
        session_id: session,
        user_id: user.id,
        product_id: product?.id ?? null,
        kind,
        created_at: days(age),
      });
    event("visit");
    for (let k = 0; k < 5; k++) {
      const product = products[groups[(j + k) % 3] * 5 + ((j * k + k + i) % 5)];
      event("view", product);
      event("rec_impression", product);
      interactions.push({
        user_id: user.id,
        product_id: product.id,
        kind: "view",
        created_at: days(age),
      });
      if ((i + j + k) % 5 === 0) event("rec_click", product);
    }
    if ((i + j) % 3 !== 0) {
      event("add_to_cart", favorite);
      interactions.push({
        user_id: user.id,
        product_id: favorite.id,
        kind: "add_to_cart",
        created_at: days(age),
      });
    }
    if ((i + j) % 4 === 0 || (j === 0 && i % 3 === 0)) {
      const quantity = 1 + (i % 3 === 0 ? 1 : 0);
      const pieces =
        favorite === jar
          ? [favorite, ceramicPairs[jarOrders++ % ceramicPairs.length]]
          : [favorite];
      const items = pieces.map((piece, index) => ({
        product_id: piece.id,
        name: piece.name,
        quantity: index === 0 ? quantity : 1,
        unit_price: piece.price,
      }));
      const subtotal = items.reduce(
        (sum, item) => sum + item.unit_price * item.quantity,
        0,
      );
      const shipping_fee = j % 2 === 1 && subtotal < 45000 ? 3990 : 0;
      orders.push({
        id: id(6, orders.length + 1),
        user_id: user.id,
        seller_id: favorite.seller_id,
        session_id: session,
        delivery: j % 2 === 0 ? "pickup" : "shipping",
        shipping_address: j % 2 === 0 ? null : "Dirección ficticia, Temuco",
        subtotal,
        shipping_fee,
        total: subtotal + shipping_fee,
        commission: Math.floor(subtotal / 10),
        status: j === 0 ? "completed" : j === 1 ? "preparing" : "paid",
        created_at: days(age),
        items,
      });
      for (const piece of pieces) {
        event("purchase", piece);
        interactions.push({
          user_id: user.id,
          product_id: piece.id,
          kind: "purchase",
          created_at: days(age),
        });
      }
      if (
        !reviews.some(
          (r) => r.user_id === user.id && r.product_id === favorite.id,
        )
      )
        reviews.push({
          user_id: user.id,
          product_id: favorite.id,
          rating: 4 + ((i + j) % 2),
          created_at: days(age),
        });
    }
  }
}
const interests = customers
  .slice(0, 3)
  .map((p, i) => ({ user_id: p.id, category_id: categories[i].id }));
const priceHistory = products
  .filter((p) => p.reference_price)
  .map((p) => ({
    product_id: p.id,
    price: p.reference_price,
    changed_at: days(12),
  }));
const data = {
  categories,
  sellers,
  products,
  profiles,
  interactions,
  events,
  orders,
  reviews,
  interests,
  priceHistory,
};
mkdirSync("data", { recursive: true });
writeFileSync("data/demo.json", JSON.stringify(data, null, 2) + "\n");

const literal = (v) =>
  v === null
    ? "null"
    : typeof v === "number" || typeof v === "boolean"
      ? String(v)
      : "'" + v.replaceAll("'", "''") + "'";
const insert = (table, cols, rows) =>
  "insert into " +
  table +
  " (" +
  cols.join(", ") +
  ") values\n" +
  rows
    .map((row) => "  (" + cols.map((c) => literal(row[c])).join(", ") + ")")
    .join(",\n") +
  " on conflict do nothing;\n";
const dated = (s) =>
  s.replace(
    /'2025-\d{2}-\d{2}T00:00:00\.000Z'|'2026-01-01T00:00:00\.000Z'/g,
    (value) =>
      "now() - interval '" +
      Math.round(
        (Date.UTC(2026, 0, 1) - Date.parse(value.slice(1, -1))) / 86400000,
      ) +
      " days'",
  );
const users = profiles
  .map(
    (p) =>
      "  ('00000000-0000-0000-0000-000000000000', " +
      literal(p.id) +
      ", 'authenticated', 'authenticated', " +
      literal(p.email) +
      ', extensions.crypt(\'AraucaniaDemo26!\', extensions.gen_salt(\'bf\', 10)), now(), \'{"provider":"email","providers":["email"]}\'::jsonb, ' +
      literal(JSON.stringify({ name: p.name })) +
      "::jsonb, now(), now(), '', '', '', '')",
  )
  .join(",\n");
let sql =
  "-- Generado por npm run seed:generate. Incluye cuentas y actividad ficticias.\nbegin;\n";
sql +=
  "insert into auth.users (instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,confirmation_token,recovery_token,email_change_token_new,email_change) values\n" +
  users +
  " on conflict do nothing;\n";
sql +=
  "insert into auth.identities (provider_id,user_id,identity_data,provider,last_sign_in_at,created_at,updated_at) select id::text,id,jsonb_build_object('sub',id::text,'email',email,'email_verified',true),'email',now(),now(),now() from auth.users where email like '%@vitrina.example' on conflict do nothing;\n";
sql +=
  profiles
    .filter((p) => p.role !== "cliente")
    .map(
      (p) =>
        "update public.profiles set role = " +
        literal(p.role) +
        " where id = " +
        literal(p.id) +
        ";",
    )
    .join("\n") + "\n";
sql += insert("public.categories", Object.keys(categories[0]), categories);
sql += insert("public.sellers", Object.keys(sellers[0]), sellers);
sql += insert(
  "public.products",
  Object.keys(products[0]).filter(
    (k) => !["images", "reference_price"].includes(k),
  ),
  products,
);
sql += products
  .filter((p) => p.model_url)
  .map(
    (p) =>
      "update public.products set model_url = " +
      literal(p.model_url) +
      " where id = " +
      literal(p.id) +
      " and model_url is null;\n",
  )
  .join("");
sql += dated(
  insert(
    "public.product_price_history",
    Object.keys(priceHistory[0]),
    priceHistory,
  ),
);
sql += insert(
  "public.product_images",
  ["product_id", "url", "position"],
  products.flatMap((p) =>
    p.images.map((url, position) => ({ product_id: p.id, url, position })),
  ),
);
sql += dated(
  insert(
    "public.orders",
    Object.keys(orders[0]).filter((k) => k !== "items"),
    orders,
  ),
);
sql += insert(
  "public.order_items",
  ["order_id", "product_id", "name", "quantity", "unit_price"],
  orders.flatMap((o) => o.items.map((it) => ({ ...it, order_id: o.id }))),
);
sql += dated(
  insert("public.interactions", Object.keys(interactions[0]), interactions),
);
sql += dated(insert("public.events", Object.keys(events[0]), events));
sql += dated(insert("public.reviews", Object.keys(reviews[0]), reviews));
sql += insert("public.interests", Object.keys(interests[0]), interests);
writeFileSync("supabase/seed.sql", sql + "commit;\n");

function id(namespace, n) {
  return (
    "00000000-0000-4" +
    String(namespace).padStart(3, "0") +
    "-8000-" +
    String(n).padStart(12, "0")
  );
}
