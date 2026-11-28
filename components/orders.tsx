"use client";

import Link from "next/link";
import { ArrowRight, MapPin, Package, Truck } from "lucide-react";
import { RateItem } from "./rate-item";
import { clp, type Order } from "@/lib/types";

export const statusLabel = {
  paid: "Pago simulado",
  preparing: "En preparación",
  completed: "Completado",
};

export function OrderList({
  orders,
  seller,
  onNext,
}: {
  orders: Order[];
  seller?: boolean;
  onNext?: (id: string, status: Order["status"]) => void;
}) {
  if (!orders.length)
    return (
      <div className="empty">
        <Package />
        <h2>Todavía no hay pedidos</h2>
        {!seller && (
          <Link href="/catalogo" className="button primary">
            Explorar catálogo <ArrowRight size={18} />
          </Link>
        )}
      </div>
    );
  return (
    <div className="order-list">
      {orders.map((order) => (
        <article className="surface order-item" key={order.id}>
          <header>
            <div>
              <h3>Pedido {order.id.slice(-8).toUpperCase()}</h3>
              <p>
                {new Date(order.created_at).toLocaleDateString("es-CL", {
                  dateStyle: "medium",
                  timeZone: "America/Santiago",
                })}
              </p>
            </div>
            <span className={"status-pill " + order.status}>
              {statusLabel[order.status]}
            </span>
          </header>
          <ul>
            {order.items.map((it) => (
              <li key={it.product_id}>
                <span>
                  {it.quantity} × {it.name}
                </span>
                <strong>{clp(it.quantity * it.unit_price)}</strong>
                {!seller && <RateItem product={it.product_id} name={it.name} />}
              </li>
            ))}
          </ul>
          <p className="order-delivery">
            {order.delivery === "pickup" ? (
              <MapPin size={16} />
            ) : (
              <Truck size={16} />
            )}
            {order.delivery === "pickup"
              ? "Retiro en el local"
              : "Despacho " + clp(order.shipping_fee)}
            {seller && order.shipping_address && (
              <span> · {order.shipping_address}</span>
            )}
          </p>
          <footer>
            {seller ? (
              <span>
                Total del pedido <strong>{clp(order.total)}</strong> · Comisión{" "}
                {clp(order.commission)}
              </span>
            ) : (
              <span>
                Total <strong>{clp(order.total)}</strong>
              </span>
            )}
            {onNext && order.status !== "completed" && (
              <button
                className="button small secondary"
                onClick={() =>
                  onNext(
                    order.id,
                    order.status === "paid" ? "preparing" : "completed",
                  )
                }
              >
                {order.status === "paid"
                  ? "Preparar pedido"
                  : "Marcar completado"}
              </button>
            )}
          </footer>
        </article>
      ))}
    </div>
  );
}
