"use client";

import Link from "next/link";
import { ArrowRight, Package } from "lucide-react";
import { OrderList } from "@/components/orders";
import { ErrorState, Loading, useStore } from "@/components/shell";
import { useResource } from "@/lib/client";
import type { Order } from "@/lib/types";

export default function MyOrders() {
  const { ready, user } = useStore();
  const { data, error } = useResource<Order[]>(
    user?.role === "cliente" ? "orders" : null,
  );
  return (
    <div className="wrap interior compact">
      <div className="page-heading">
        <p className="eyebrow">
          <Package size={17} /> TU CUENTA
        </p>
        <h1>Mis pedidos</h1>
        <p>Revisa el estado de tus compras por local.</p>
      </div>
      {!ready ? (
        <Loading />
      ) : user?.role !== "cliente" ? (
        <div className="empty">
          <p>Ingresa con una cuenta de cliente.</p>
          <Link className="button primary" href="/acceso">
            Iniciar sesión <ArrowRight size={17} />
          </Link>
        </div>
      ) : error ? (
        <ErrorState text={error} />
      ) : !data ? (
        <Loading />
      ) : (
        <OrderList orders={data} />
      )}
    </div>
  );
}
