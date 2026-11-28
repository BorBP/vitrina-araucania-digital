"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowRight,
  CircleHelp,
  Compass,
  FlaskConical,
  LogOut,
  MapPin,
  Search,
  ShoppingBag,
  Sparkles,
  UserRound,
  X,
} from "lucide-react";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { api, emit } from "@/lib/client";
import {
  clp,
  type CartLine,
  type Catalog,
  type Product,
  type Profile,
} from "@/lib/types";

type Store = {
  user: Profile | null;
  ready: boolean;
  demo: boolean;
  cart: CartLine[];
  add: (product: Product, quantity?: number) => void;
  quantity: (id: string, quantity: number) => void;
  clear: () => void;
  refreshCart: () => Promise<void>;
  refreshUser: () => Promise<void>;
  notify: (text: string) => void;
};
const StoreContext = createContext<Store | null>(null);
export const useStore = () => useContext(StoreContext)!;

export function Logo() {
  return (
    <Link href="/" className="brand" aria-label="Vitrina Araucanía, inicio">
      <img src="/icon.svg" alt="" width="41" height="41" />
      <span>
        Vitrina <strong>Araucanía</strong>
      </span>
    </Link>
  );
}

export function StoreShell({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<{
    user: Profile | null;
    demo: boolean;
  } | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [notice, setNotice] = useState("");
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const pathname = usePathname();
  const router = useRouter();
  async function refreshUser() {
    setSession(await api("me"));
  }
  useEffect(() => {
    void refreshUser().catch(() => setSession({ user: null, demo: false }));
    try {
      setCart(JSON.parse(localStorage.getItem("va-cart") ?? "[]"));
    } catch {
      setCart([]);
    }
    setLoaded(true);
    if (!sessionStorage.getItem("va-visit")) {
      sessionStorage.setItem("va-visit", "1");
      emit("visit");
    }
  }, []);
  useEffect(() => {
    if (loaded) {
      const snapshot = cart.map((line) =>
        line.product.image.startsWith("data:")
          ? {
              ...line,
              product: {
                ...line.product,
                image: "/art/pieza-6.svg",
                images: [],
              },
            }
          : line,
      );
      try {
        localStorage.setItem("va-cart", JSON.stringify(snapshot));
      } catch {
        /* El carrito sigue disponible en esta pestaña. */
      }
    }
  }, [cart, loaded]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 3000);
    return () => clearTimeout(timer);
  }, [notice]);
  function add(product: Product, count = 1) {
    const current = cart.find((line) => line.product.id === product.id);
    if (!current && cart.length >= 30) {
      setNotice("Puedes comprar hasta 30 piezas distintas por pedido.");
      return;
    }
    if ((current?.quantity ?? 0) >= Math.min(product.stock, 20)) {
      setNotice("Ya tienes el máximo disponible.");
      return;
    }
    const amount = Math.min(
      (current?.quantity ?? 0) + count,
      product.stock,
      20,
    );
    setCart((lines) =>
      current
        ? lines.map((line) =>
            line.product.id === product.id
              ? { product, quantity: amount }
              : line,
          )
        : [...lines, { product, quantity: amount }],
    );
    emit("add_to_cart", product.id);
    setNotice("Agregaste " + product.name + " al carrito.");
  }
  function quantity(id: string, count: number) {
    setCart((lines) =>
      count <= 0
        ? lines.filter((line) => line.product.id !== id)
        : lines.map((line) =>
            line.product.id === id
              ? { ...line, quantity: Math.min(count, line.product.stock, 20) }
              : line,
          ),
    );
  }
  async function refreshCart() {
    const { products } = await api<Catalog>("catalog");
    const byId = new Map(products.map((product) => [product.id, product]));
    setCart((lines) =>
      lines.flatMap((line) => {
        const product = byId.get(line.product.id);
        return product && product.stock > 0
          ? [{ product, quantity: Math.min(product.stock, line.quantity) }]
          : [];
      }),
    );
    setNotice("Carrito actualizado con los precios y el stock vigentes.");
  }
  function search(event: FormEvent) {
    event.preventDefault();
    router.push(
      "/catalogo" + (q.trim() ? "?q=" + encodeURIComponent(q.trim()) : ""),
    );
  }
  const user = session?.user ?? null;
  const isPanel = pathname === "/vendedor" || pathname === "/admin";
  const account =
    user?.role === "vendedor"
      ? "/vendedor"
      : user?.role === "admin"
        ? "/admin"
        : user
          ? "/pedidos"
          : "/acceso";
  const bagCount = cart.reduce((sum, line) => sum + line.quantity, 0);
  return (
    <StoreContext.Provider
      value={{
        user,
        ready: Boolean(session),
        demo: session?.demo ?? false,
        cart,
        add,
        quantity,
        clear: () => setCart([]),
        refreshCart,
        refreshUser,
        notify: setNotice,
      }}
    >
      <a className="skip" href="#main">
        Saltar al contenido
      </a>
      {session?.demo && (
        <div className="demo-bar">
          <FlaskConical size={13} />
          <strong>Modo demo</strong>
          <span>· Datos de muestra y pagos simulados</span>
        </div>
      )}
      <header className="market-header">
        <div className="wrap market-top">
          <Logo />
          <form className="market-search" role="search" onSubmit={search}>
            <input
              aria-label="Buscar en la vitrina"
              placeholder="Busca productos, locales y más"
              value={q}
              onChange={(event) => setQ(event.target.value)}
            />
            <button aria-label="Buscar" type="submit">
              <Search size={22} />
            </button>
          </form>
          <div className="market-tools">
            <Link
              className="icon-button"
              href={account}
              aria-label={user ? "Mi cuenta" : "Iniciar sesión"}
              title={user ? user.name : "Iniciar sesión"}
            >
              <UserRound size={21} />
            </Link>
            <Link
              className="icon-button cart-icon"
              href="/carrito"
              aria-label={"Carrito, " + bagCount + " productos"}
            >
              <ShoppingBag size={21} />
              {bagCount > 0 && <span>{bagCount}</span>}
            </Link>
          </div>
        </div>
        <div className="market-navline">
          <div className="wrap market-nav-wrap">
            <div className="market-region">
              <MapPin size={17} /> <span>La Araucanía, Chile</span>
            </div>
            <nav className="market-nav" aria-label="Navegación principal">
              <Link
                href="/locales"
                aria-current={pathname === "/locales" ? "page" : undefined}
              >
                Recorre los locales
              </Link>
              <Link
                href="/catalogo"
                aria-current={pathname === "/catalogo" ? "page" : undefined}
              >
                Catálogo
              </Link>
            </nav>
          </div>
        </div>
      </header>
      <main id="main">{children}</main>
      <footer className="site-footer">
        <div className="wrap footer-main">
          <div>
            <Logo />
            <p>Artesanía y oficios de La Araucanía, Chile.</p>
          </div>
          <nav aria-label="Más información">
            <Link href="/locales">Locales</Link>
            <Link href="/privacidad">Privacidad</Link>
          </nav>
        </div>
        {user && (
          <div className="wrap footer-session">
            <button
              className="text-button"
              onClick={async () => {
                try {
                  await api("auth/logout", {});
                  await refreshUser();
                  router.push("/");
                } catch (error) {
                  setNotice((error as Error).message);
                }
              }}
            >
              <LogOut size={16} /> Cerrar sesión de {user.name}
            </button>
          </div>
        )}
      </footer>
      {!isPanel &&
        (open ? (
          <Assistant onClose={() => setOpen(false)} />
        ) : (
          <button
            className="button primary chat-launcher"
            type="button"
            aria-label="Abrir asistente de compras"
            onClick={() => setOpen(true)}
          >
            <Sparkles size={18} /> <span>Ayuda de compra</span>
          </button>
        ))}
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
    </StoreContext.Provider>
  );
}

type ChatReply = { answer: string; products: Product[]; source: string };
function Assistant({ onClose }: { onClose: () => void }) {
  const [message, setMessage] = useState("");
  const [turns, setTurns] = useState<{ question: string; reply: ChatReply }[]>(
    [],
  );
  const [busy, setBusy] = useState(false);
  async function ask(question: string) {
    if (!question.trim() || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const reply = await api<ChatReply>("assistant", { message: question });
      setTurns((list) => [...list, { question, reply }]);
    } catch (error) {
      setTurns((list) => [
        ...list,
        {
          question,
          reply: {
            answer: (error as Error).message,
            products: [],
            source: "error",
          },
        },
      ]);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="chat" aria-label="Asistente de compras">
      <header>
        <div>
          <Sparkles size={19} /> <strong>Asistente de compras</strong>
        </div>
        <button
          className="icon-button"
          aria-label="Cerrar chat"
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </header>
      <div className="chat-history" aria-live="polite">
        <p className="chat-answer">
          Hola, ¿qué pieza estás buscando? Cuéntame tu presupuesto o el material
          que prefieres.
        </p>
        {!turns.length && (
          <button
            className="chat-prompt"
            onClick={() => ask("Busco un regalo de lana bajo $20.000")}
          >
            Busco un regalo de lana bajo $20.000 <ArrowRight size={14} />
          </button>
        )}
        {turns.map(({ question, reply }, i) => (
          <div className="chat-turn" key={i}>
            <p className="chat-question">{question}</p>
            <p className="chat-answer">{reply.answer}</p>
            {reply.products.map((p) => (
              <Link key={p.id} href={"/producto/" + p.slug} onClick={onClose}>
                <span>{p.name}</span>
                <strong>{clp(p.price)}</strong>
              </Link>
            ))}
            {reply.source !== "error" && (
              <small>
                {reply.source === "ia"
                  ? "Respuesta asistida por IA"
                  : "Búsqueda en el catálogo"}
              </small>
            )}
          </div>
        ))}
        {busy && <p>Buscando en la vitrina…</p>}
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void ask(message);
        }}
      >
        <input
          aria-label="Mensaje para el asistente"
          placeholder="Escribe tu consulta"
          value={message}
          maxLength={350}
          onChange={(event) => setMessage(event.target.value)}
        />
        <button
          className="button primary icon-button"
          type="submit"
          disabled={busy || !message.trim()}
          aria-label="Enviar consulta"
        >
          <ArrowRight size={19} />
        </button>
      </form>
    </section>
  );
}

export function Loading({ label = "Cargando vitrina…" }: { label?: string }) {
  return (
    <div className="loading" role="status">
      <Compass size={21} /> {label}
    </div>
  );
}
export function ErrorState({ text }: { text: string }) {
  return (
    <p className="alert error" role="alert">
      <CircleHelp size={19} /> {text}
    </p>
  );
}
