"use client";

import Link from "next/link";
import {
  ArrowRight,
  Check,
  CircleCheck,
  CreditCard,
  Coins,
  LockKeyhole,
  MapPin,
  ShoppingBag,
  Truck,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { groupCart } from "@/components/cart";
import { ErrorState, useStore } from "@/components/shell";
import { api } from "@/lib/client";
import { SHIPPING_FEE, SHIPPING_THRESHOLD, shippingFee } from "@/lib/comercio";
import { checkoutRequest, type CheckoutToken } from "@/lib/carrito";
import { rutas } from "@/lib/contrato";
import { clp, type Order } from "@/lib/types";

export default function CheckoutPage() {
  const { user, ready, cart, clear, refreshCart } = useStore();
  const [delivery, setDelivery] = useState<Order["delivery"]>("pickup");
  const [step, setStep] = useState(0);
  const [address, setAddress] = useState("");
  const [payment, setPayment] = useState<"approved" | "declined">("approved");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [orders, setOrders] = useState<Order[] | null>(null);
  const token = useRef<CheckoutToken | null>(null);
  const stepHeadingRef = useRef<HTMLHeadingElement>(null);
  const prevStep = useRef(0);
  useEffect(() => {
    if (prevStep.current !== step) {
      prevStep.current = step;
      stepHeadingRef.current?.focus();
    }
  }, [step]);
  const groups = groupCart(cart);
  const subtotal = groups.reduce((sum, group) => sum + group.subtotal, 0);
  const fee = groups.reduce(
    (sum, group) => sum + shippingFee(group.subtotal, delivery),
    0,
  );
  async function advance(event: FormEvent) {
    event.preventDefault();
    if (step < 2) {
      setStep(step + 1);
      return;
    }
    if (busy) return;
    setError("");
    setBusy(true);
    const request = checkoutRequest(
      cart,
      delivery,
      address,
      payment,
      token.current,
    );
    token.current = request.token;
    try {
      const result = await api(rutas.checkout, request.body);
      setOrders(result);
      clear();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function updateCart() {
    setBusy(true);
    try {
      await refreshCart();
      setError("");
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (orders)
    return (
      <div className="wrap interior compact">
        <div className="empty confirmation">
          <CircleCheck size={48} />
          <p className="eyebrow">Pago simulado aprobado</p>
          <h1>¡Pedido confirmado!</h1>
          <p>
            Generamos{" "}
            {orders.length === 1
              ? "un pedido de prueba"
              : orders.length + " pedidos de prueba"}{" "}
            por {clp(orders.reduce((total, order) => total + order.total, 0))}{" "}
            en total.
          </p>
          <div className="actions">
            <Link href="/pedidos" className="button primary">
              Ver mis pedidos <ArrowRight size={18} />
            </Link>
            <Link href="/catalogo" className="button secondary">
              Volver al catálogo
            </Link>
          </div>
        </div>
      </div>
    );
  return (
    <div className="wrap interior">
      <p className="breadcrumbs">
        <Link href="/carrito">Carrito</Link> / <span>Entrega y pago</span>
      </p>
      <div className="page-heading">
        <p className="eyebrow">
          <LockKeyhole size={14} /> Compra de prueba
        </p>
        <h1>Entrega y pago</h1>
        <p>Elige cómo recibir tus piezas y prueba el pago simulado.</p>
      </div>
      {!cart.length ? (
        <div className="empty">
          <ShoppingBag />
          <h2>Agrega una pieza para comprar</h2>
          <Link className="button primary" href="/catalogo">
            Explorar catálogo <ArrowRight size={17} />
          </Link>
        </div>
      ) : (
        <form onSubmit={advance} className="checkout-grid">
          <div className="cart-groups">
            <ol className="checkout-progress" aria-label="Pasos de la compra">
              {["Entrega", "Pago", "Revisión"].map((label, index) => (
                <li
                  key={label}
                  aria-current={index === step ? "step" : undefined}
                >
                  <span>{index < step ? <Check size={15} /> : index + 1}</span>{" "}
                  {label}
                </li>
              ))}
            </ol>
            {ready && user?.role !== "cliente" && (
              <div className="alert">
                <p>
                  {user
                    ? "Usa una cuenta de cliente para hacer un pedido."
                    : "Inicia sesión como cliente para confirmar tu compra."}
                </p>
                <Link
                  className="button primary small"
                  href="/acceso?next=/checkout"
                >
                  Ir al acceso <ArrowRight size={16} />
                </Link>
              </div>
            )}
            {step === 0 && (
              <section className="surface checkout-step">
                <h2 ref={stepHeadingRef} tabIndex={-1}>
                  1. Entrega
                </h2>
                <div className="choices">
                  <label className="choice">
                    <input
                      name="delivery"
                      type="radio"
                      checked={delivery === "pickup"}
                      onChange={() => setDelivery("pickup")}
                    />
                    <MapPin size={22} />
                    <span>
                      <strong>Retiro en el local</strong>
                      <small>Gratis, previa coordinación</small>
                    </span>
                  </label>
                  <label className="choice">
                    <input
                      name="delivery"
                      type="radio"
                      checked={delivery === "shipping"}
                      onChange={() => setDelivery("shipping")}
                    />
                    <Truck size={22} />
                    <span>
                      <strong>Despacho</strong>
                      <small>
                        {clp(SHIPPING_FEE)} por local bajo{" "}
                        {clp(SHIPPING_THRESHOLD)}
                      </small>
                    </span>
                  </label>
                </div>
                {delivery === "shipping" && (
                  <label>
                    Dirección y comuna
                    <input
                      required
                      minLength={8}
                      maxLength={250}
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Calle, número y comuna"
                      autoComplete="street-address"
                    />
                  </label>
                )}
              </section>
            )}
            {step === 1 && (
              <section className="surface checkout-step">
                <h2 ref={stepHeadingRef} tabIndex={-1}>
                  2. Pago de prueba
                </h2>
                <div className="payment-intro">
                  <CreditCard size={24} />
                  <div>
                    <strong>Pago en línea · Sandbox</strong>
                    <p>No necesitas ingresar tarjeta ni datos bancarios.</p>
                  </div>
                  <div className="payment-intro stablecoin">
                    <Coins size={23} />
                    <div>
                      <strong>Stablecoin · Próximamente</strong>
                      <p>
                        Propuesta de pago digital sujeta a evaluación
                        regulatoria.
                      </p>
                    </div>
                  </div>
                  <Check size={20} />
                </div>
                <label>
                  Resultado de prueba
                  <select
                    value={payment}
                    onChange={(e) => {
                      setError("");
                      setPayment(e.target.value as typeof payment);
                    }}
                  >
                    <option value="approved">Aprobar pago simulado</option>
                    <option value="declined">Rechazar pago simulado</option>
                  </select>
                </label>
              </section>
            )}
            {step === 2 && (
              <section className="surface checkout-step checkout-review">
                <h2 ref={stepHeadingRef} tabIndex={-1}>
                  3. Revisa tu pedido
                </h2>
                <dl>
                  <div>
                    <dt>Entrega</dt>
                    <dd>
                      {delivery === "pickup" ? "Retiro en cada local" : address}
                    </dd>
                  </div>
                  <div>
                    <dt>Pago</dt>
                    <dd>
                      Pasarela simulada ·{" "}
                      {payment === "approved" ? "Aprobación" : "Rechazo"} de
                      prueba
                    </dd>
                  </div>
                  {groups.map((group) => (
                    <div key={group.seller.id}>
                      <dt>
                        Local {group.seller.local_number} · {group.seller.name}
                      </dt>
                      <dd>
                        {group.lines
                          .map(
                            (line) => line.quantity + " × " + line.product.name,
                          )
                          .join(", ")}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}
            {step > 0 && (
              <button
                className="button secondary checkout-back"
                disabled={busy}
                type="button"
                onClick={() => {
                  setError("");
                  setStep(step - 1);
                }}
              >
                Volver {step === 2 ? "al pago" : "a entrega"}
              </button>
            )}
            {error && <ErrorState text={error} />}
            {/^(El stock cambió|El precio cambió)/.test(error) && (
              <button
                type="button"
                className="button secondary"
                disabled={busy}
                onClick={updateCart}
              >
                Actualizar carrito
              </button>
            )}
          </div>
          <aside className="surface order-summary">
            <h2>Resumen del pedido</h2>
            <dl>
              {groups.map((g) => (
                <div key={g.seller.id}>
                  <dt>{g.seller.name}</dt>
                  <dd>{clp(g.subtotal)}</dd>
                </div>
              ))}
              <div>
                <dt>Entrega</dt>
                <dd>{fee ? clp(fee) : "Gratis"}</dd>
              </div>
              <div className="summary-total">
                <dt>Total</dt>
                <dd>{clp(subtotal + fee)}</dd>
              </div>
            </dl>
            <button
              type="submit"
              className="button primary"
              disabled={busy || (step === 2 && user?.role !== "cliente")}
            >
              {busy
                ? "Confirmando…"
                : ["Continuar al pago", "Revisar pedido", "Simular pago"][
                    step
                  ]}{" "}
              <ArrowRight size={18} />
            </button>
            <p className="muted">Se genera un pedido por cada local.</p>
          </aside>
        </form>
      )}
    </div>
  );
}
