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
  MessageCircle,
  UserRound,
  X,
} from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  addToCart,
  cartIds,
  cartSnapshot,
  reconcile,
  restoreCart,
  setQuantity,
} from "@/lib/carrito";
import { api, emit } from "@/lib/client";
import { rutas, type AssistantResponse, type MeResponse } from "@/lib/contrato";
import { clp, type CartLine, type Product, type Profile } from "@/lib/types";

/** Estado compartido del sitio: sesión, carrito y avisos. */
type ShellState = {
  user: Profile | null;
  ready: boolean;
  demo: boolean;
  demoNotice: boolean;
  cart: CartLine[];
  add: (product: Product, quantity?: number) => void;
  quantity: (id: string, quantity: number) => void;
  clear: () => void;
  refreshCart: () => Promise<void>;
  refreshUser: () => Promise<void>;
  notify: (text: string) => void;
};
const departments = [
  ["textiles", "Textiles y lana"],
  ["plateria", "Platería mapuche"],
  ["ceramica", "Cerámica"],
  ["madera", "Madera"],
  ["cuero", "Cuero"],
  ["cesteria", "Cestería"],
  ["instrumentos", "Instrumentos"],
  ["recuerdos", "Recuerdos"],
] as const;

const StoreContext = createContext<ShellState | null>(null);
export const useStore = () => useContext(StoreContext)!;

export function Logo() {
  return (
    <Link href="/" className="brand" aria-label="Vitrina Araucanía, inicio">
      <img src="/icon.svg" alt="" width="36" height="36" />
      <span>
        Vitrina <strong>Araucanía</strong>
      </span>
    </Link>
  );
}

export function StoreShell({
  children,
  initialSession = null,
}: {
  children: ReactNode;
  initialSession?: MeResponse | null;
}) {
  const [session, setSession] = useState<MeResponse | null>(initialSession);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [notice, setNotice] = useState("");
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const launcherRef = useRef<HTMLButtonElement>(null);
  const chatOpenerRef = useRef<HTMLElement | null>(null);
  const chatWasOpenRef = useRef(false);
  const pathname = usePathname();
  const router = useRouter();
  function openAssistant() {
    const active = document.activeElement;
    chatOpenerRef.current = active instanceof HTMLElement ? active : null;
    setOpen(true);
  }
  const closeAssistant = useCallback(() => {
    setOpen(false);
  }, []);
  useEffect(() => {
    if (open) {
      chatWasOpenRef.current = true;
      return;
    }
    if (!chatWasOpenRef.current) return;
    chatWasOpenRef.current = false;
    // Restaura el foco tras el commit de React, cuando el launcher ya volvió a montarse.
    const target = chatOpenerRef.current;
    if (
      target &&
      target.isConnected &&
      !target.classList.contains("chat-launcher")
    ) {
      target.focus();
    } else {
      launcherRef.current?.focus();
    }
    chatOpenerRef.current = null;
  }, [open]);
  async function refreshUser() {
    setSession(await api(rutas.me));
  }
  useEffect(() => {
    let active = true;
    if (!initialSession) {
      void api(rutas.me)
        .then((next) => {
          if (active) setSession(next);
        })
        .catch(() => {
          if (active)
            setSession({ user: null, demo: false, demoNotice: false });
        });
    }
    // Hidrata el carrito en microtarea para evitar desajuste SSR y renders en cascada.
    queueMicrotask(() => {
      if (!active) return;
      try {
        const saved: CartLine[] = JSON.parse(
          localStorage.getItem("va-cart") ?? "[]",
        );
        setCart(restoreCart(saved));
      } catch {
        setCart([]);
      }
      setLoaded(true);
    });
    if (!sessionStorage.getItem("va-visit")) {
      sessionStorage.setItem("va-visit", "1");
      emit("visit");
    }
    return () => {
      active = false;
    };
  }, [initialSession]);
  useEffect(() => {
    if (loaded) {
      try {
        localStorage.setItem("va-cart", JSON.stringify(cartSnapshot(cart)));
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
    const result = addToCart(cart, product, count);
    if (result.added) {
      setCart(result.cart);
      emit("add_to_cart", product.id);
    }
    setNotice(result.notice);
  }
  function quantity(id: string, count: number) {
    setCart((lines) => setQuantity(lines, id, count));
  }
  async function refreshCart() {
    // Solo las piezas del carrito, no el catálogo completo.
    const ids = cartIds(cart);
    const { products } = ids.length
      ? await api(rutas.catalogo("ids=" + ids.join(",")))
      : { products: [] };
    setCart((lines) => reconcile(lines, products));
    setNotice("Carrito actualizado con los precios y el stock vigentes.");
  }
  function search(event: FormEvent) {
    event.preventDefault();
    router.push(
      "/catalogo" + (q.trim() ? "?q=" + encodeURIComponent(q.trim()) : ""),
    );
  }
  const user = session?.user ?? null;
  const showDemoNotice = Boolean(session?.demo || session?.demoNotice);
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
        demoNotice: showDemoNotice,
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
      {showDemoNotice && (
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
              placeholder="Busca piezas, materiales o locales"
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
              <UserRound size={20} />
              <span className="tool-label">Mi cuenta</span>
            </Link>
            <Link
              className="icon-button cart-icon"
              href="/carrito"
              aria-label={"Carrito, " + bagCount + " productos"}
            >
              <ShoppingBag size={20} />
              <span className="tool-label">Carrito</span>
              <span className="cart-count" aria-hidden="true">
                {bagCount}
              </span>
            </Link>
          </div>
        </div>
        <div className="market-navline">
          <div className="wrap market-nav-wrap">
            <nav className="market-nav" aria-label="Navegación principal">
              <Link
                href="/catalogo"
                aria-current={pathname === "/catalogo" ? "page" : undefined}
              >
                Todo el catálogo
              </Link>
              {departments.map(([id, name]) => (
                <Link key={id} href={"/catalogo?category=" + id}>
                  {name}
                </Link>
              ))}
            </nav>
            <Link
              className="market-region"
              href="/locales"
              aria-current={
                pathname.startsWith("/locales") ? "page" : undefined
              }
            >
              <MapPin size={16} /> Locales del Mercado
            </Link>
          </div>
        </div>
      </header>
      <main id="main">{children}</main>
      <footer className="site-footer">
        <div className="wrap footer-main">
          <div>
            <Logo />
            <p>Artesanía y oficios de La Araucanía.</p>
            <p className="footer-location">
              <MapPin size={15} /> Temuco, Chile
            </p>
          </div>
          <nav className="footer-links" aria-label="Enlaces de la tienda">
            <div>
              <strong>Comprar</strong>
              <Link href="/catalogo">Catálogo</Link>
              <Link href="/locales">Locales del Mercado</Link>
            </div>
            <div>
              <strong>Vende con nosotros</strong>
              <Link href="/vendedor">Panel del vendedor</Link>
            </div>
            <div>
              <strong>Ayuda</strong>
              <Link href="/pedidos">Mis pedidos</Link>
              {!isPanel && (
                <button type="button" onClick={openAssistant}>
                  Ayuda de compra
                </button>
              )}
            </div>
            <div>
              <strong>Información legal</strong>
              <Link href="/privacidad">Privacidad</Link>
              <Link href="/creditos">Créditos fotográficos</Link>
            </div>
          </nav>
        </div>
        <div className="wrap footer-bottom">
          <small>Vitrina Araucanía · Proyecto INACAP</small>
          <div
            className="payment-marks"
            aria-label="Medios de pago en el prototipo"
          >
            <span>Webpay</span>
            <span>Mercado Pago</span>
          </div>
        </div>
        {user && (
          <div className="wrap footer-session">
            <button
              className="text-button"
              onClick={async () => {
                try {
                  await api(rutas.logout, {});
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
          <Assistant onClose={closeAssistant} />
        ) : (
          <button
            ref={launcherRef}
            className="chat-launcher"
            type="button"
            aria-label="Abrir asistente de compras"
            onClick={openAssistant}
          >
            <MessageCircle size={19} /> <span>Ayuda de compra</span>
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

type ChatReply = AssistantResponse;
function Assistant({ onClose }: { onClose: () => void }) {
  const [message, setMessage] = useState("");
  const [turns, setTurns] = useState<{ question: string; reply: ChatReply }[]>(
    [],
  );
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (
        event.key === "Escape" &&
        !event.defaultPrevented &&
        !document.querySelector("dialog[open]")
      ) {
        event.preventDefault();
        onClose();
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);
  async function ask(question: string) {
    if (!question.trim() || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const reply = await api(rutas.asistente, { message: question });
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
          <MessageCircle size={19} /> <strong>Asistente de compras</strong>
        </div>
        <button
          className="icon-button"
          type="button"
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
            type="button"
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
          ref={inputRef}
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
