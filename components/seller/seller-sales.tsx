"use client";

import { BadgeDollarSign } from "lucide-react";
import { OrderList } from "@/components/orders";
import { clp, type Order } from "@/lib/types";

/** Resumen de ventas, comisiones e ingresos netos del local. */
export function SellerSales({ orders }: { orders: Order[] }) {
  const sales = orders.reduce((sum, o) => sum + o.subtotal, 0);
  const fees = orders.reduce((sum, o) => sum + o.commission, 0);
  return (
    <>
      <div className="panel-subhead">
        <div>
          <h2>Ventas del local</h2>
          <p>Montos de pedidos simulados en pesos chilenos.</p>
        </div>
      </div>
      <div className="kpi-grid seller-kpis">
        {[
          ["Venta de piezas", clp(sales)],
          ["Comisión de la vitrina", clp(fees)],
          ["Ingreso por piezas", clp(sales - fees)],
          ["Pedidos", orders.length],
        ].map(([label, value]) => (
          <article key={label} className="surface kpi">
            <BadgeDollarSign size={19} />
            <span>{label}</span>
            <strong>{value}</strong>
          </article>
        ))}
      </div>
      <OrderList orders={orders} seller />
    </>
  );
}
