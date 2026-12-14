"use client";

import { OrderList } from "@/components/orders";
import type { Order, OrderStatus } from "@/lib/types";

/** Pestaña de pedidos recibidos del local con avance de estado. */
export function SellerOrders({
  orders,
  busy,
  onChangeStatus,
}: {
  orders: Order[];
  busy: boolean;
  onChangeStatus: (id: string, status: OrderStatus) => void;
}) {
  return (
    <>
      <div className="panel-subhead">
        <div>
          <h2>Pedidos recibidos</h2>
          <p>Actualiza el estado según el avance de la entrega.</p>
        </div>
      </div>
      <OrderList
        orders={orders}
        seller
        onNext={(id, status) => {
          if (!busy) onChangeStatus(id, status);
        }}
      />
    </>
  );
}
