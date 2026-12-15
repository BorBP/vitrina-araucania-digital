"use client";

import Link from "next/link";
import {
  ArrowRight,
  MapPin,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  Truck,
} from "lucide-react";
import { useStore } from "./shell";
import { maxUnits, SHIPPING_THRESHOLD } from "@/lib/comercio";
import { clp, type CartLine } from "@/lib/types";

export function groupCart(cart: CartLine[]) {
  const groups = new Map<
    string,
    {
      lines: CartLine[];
      subtotal: number;
      seller: CartLine["product"]["seller"];
    }
  >();
  for (const line of cart) {
    const seller = line.product.seller;
    const group = groups.get(seller.id) ?? { lines: [], subtotal: 0, seller };
    group.lines.push(line);
    group.subtotal += line.product.price * line.quantity;
    groups.set(seller.id, group);
  }
  return [...groups.values()];
}

export function CartPage() {
  const { cart, quantity } = useStore();
  const groups = groupCart(cart);
  const subtotal = groups.reduce((sum, group) => sum + group.subtotal, 0);
  return (
    <div className="wrap interior">
      <p className="breadcrumbs">
        <Link href="/">Inicio</Link> / <span>Carrito</span>
      </p>
      <div className="page-heading">
        <p className="eyebrow">Tu compra</p>
        <h1>Tu carrito</h1>
        <p>Revisa las piezas que elegiste en cada local.</p>
      </div>
      {!groups.length ? (
        <div className="empty">
          <ShoppingBag />
          <h2>Tu carrito está vacío</h2>
          <p>Encuentra una pieza hecha a mano en la vitrina.</p>
          <Link className="button primary" href="/catalogo">
            Explorar catálogo <ArrowRight size={18} />
          </Link>
        </div>
      ) : (
        <div className="checkout-grid">
          <div className="cart-groups">
            {groups.map((group) => (
              <section className="surface cart-group" key={group.seller.id}>
                <header>
                  <div>
                    <h2>{group.seller.name}</h2>
                    <p>
                      <MapPin size={15} /> {group.seller.commune}
                    </p>
                  </div>
                  <strong>{clp(group.subtotal)}</strong>
                </header>
                {group.lines.map(({ product: p, quantity: qty }) => (
                  <div className="cart-line" key={p.id}>
                    <Link href={"/producto/" + p.slug}>
                      <img src={p.image} width={61} height={50} alt="" />
                    </Link>
                    <div>
                      <Link
                        className="piece-title"
                        href={"/producto/" + p.slug}
                      >
                        {p.name}
                      </Link>
                      <p>{clp(p.price)} c/u</p>
                    </div>
                    <div className="quantity-stepper">
                      <button
                        aria-label={"Quitar una unidad de " + p.name}
                        onClick={() => quantity(p.id, qty - 1)}
                      >
                        <Minus size={15} />
                      </button>
                      <span>{qty}</span>
                      <button
                        aria-label={"Agregar una unidad de " + p.name}
                        disabled={qty >= maxUnits(p)}
                        onClick={() => quantity(p.id, qty + 1)}
                      >
                        <Plus size={15} />
                      </button>
                    </div>
                    <button
                      className="icon-button"
                      aria-label={"Eliminar " + p.name}
                      onClick={() => quantity(p.id, 0)}
                    >
                      <Trash2 size={17} />
                    </button>
                  </div>
                ))}
                <div className="shipping-progress">
                  <p>
                    <Truck size={18} />{" "}
                    {group.subtotal >= SHIPPING_THRESHOLD
                      ? "Este local ya tiene despacho gratis"
                      : "Te faltan " +
                        clp(SHIPPING_THRESHOLD - group.subtotal) +
                        " para despacho gratis en este local"}
                  </p>
                  <progress
                    value={Math.min(group.subtotal, SHIPPING_THRESHOLD)}
                    max={SHIPPING_THRESHOLD}
                    aria-label="Avance para despacho gratis"
                  />
                </div>
              </section>
            ))}
          </div>
          <aside className="surface order-summary">
            <h2>Resumen</h2>
            <dl>
              <div>
                <dt>Subtotal de piezas</dt>
                <dd>{clp(subtotal)}</dd>
              </div>
              <div>
                <dt>Entrega</dt>
                <dd>Por definir</dd>
              </div>
            </dl>
            <p className="muted">
              Puedes elegir retiro o despacho en el siguiente paso.
            </p>
            <Link className="button primary" href="/checkout">
              Continuar al pago <ArrowRight size={18} />
            </Link>
            <Link className="text-button centered" href="/catalogo">
              Seguir explorando
            </Link>
          </aside>
        </div>
      )}
    </div>
  );
}
