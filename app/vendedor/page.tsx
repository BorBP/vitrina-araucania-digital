"use client";

import Link from "next/link";
import {
  ArrowRight,
  Boxes,
  ChartNoAxesColumn,
  Package,
  Store,
} from "lucide-react";
import { useState } from "react";
import { SellerInventory } from "@/components/seller/seller-inventory";
import { SellerOrders } from "@/components/seller/seller-orders";
import { SellerSales } from "@/components/seller/seller-sales";
import { ErrorState, Loading, useStore } from "@/components/shell";
import { api, useResource } from "@/lib/client";
import { rutas, type Ok, type Ruta } from "@/lib/contrato";

const tabs = [
  ["inventory", "Productos", Boxes],
  ["orders", "Pedidos", Package],
  ["sales", "Ventas", ChartNoAxesColumn],
] as const;

export default function SellerPage() {
  const { user, ready, notify } = useStore();
  const { data, error, refresh } = useResource(
    user?.role === "vendedor" ? rutas.vendedor : null,
  );
  const [tab, setTab] = useState<(typeof tabs)[number][0]>("inventory");
  const [failed, setFailed] = useState("");
  const [busy, setBusy] = useState(false);

  async function mutate<Body>(
    path: Ruta<Ok, Body>,
    body: Body,
    notice: string,
  ) {
    setFailed("");
    setBusy(true);
    try {
      await api(path, body);
      refresh();
      notify(notice);
      return true;
    } catch (error) {
      setFailed((error as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="wrap interior panel-page">
      <p className="breadcrumbs">
        <Link href="/">Inicio</Link> / <span>Panel del vendedor</span>
      </p>
      <div className="page-heading">
        <p className="eyebrow">
          <Store size={17} /> Tu local
        </p>
        <h1>Panel del vendedor</h1>
        <p>
          {data?.seller.name ?? "Gestiona tus fichas, pedidos y ventas."}
          {data ? " · " + data.seller.commune : ""}
        </p>
      </div>
      {!ready ? (
        <Loading />
      ) : user?.role !== "vendedor" ? (
        <div className="empty">
          <p>Ingresa con una cuenta de vendedor.</p>
          <Link className="button primary" href="/acceso">
            Ir al acceso <ArrowRight size={17} />
          </Link>
        </div>
      ) : error ? (
        <ErrorState text={error} />
      ) : !data ? (
        <Loading />
      ) : (
        <div className="dashboard-layout">
          <aside
            className="dashboard-sidebar"
            aria-label="Secciones del vendedor"
          >
            <p>{data.seller.name}</p>
            {tabs.map(([name, label, Icon]) => (
              <button
                key={name}
                aria-pressed={tab === name}
                className={tab === name ? "on" : ""}
                onClick={() => {
                  setTab(name);
                  setFailed("");
                }}
              >
                <Icon size={18} /> {label}
              </button>
            ))}
            <Link className="arrow-link" href={"/locales/" + data.seller.id}>
              Ver mi vitrina <ArrowRight size={16} />
            </Link>
          </aside>
          <div className="dashboard-body">
            {failed && <ErrorState text={failed} />}
            {tab === "inventory" && (
              <SellerInventory
                products={data.products}
                categories={data.categories}
                busy={busy}
                onClearError={() => setFailed("")}
                onSave={(input, target) =>
                  mutate(
                    rutas.guardarPieza,
                    {
                      ...input,
                      id: target === "new" ? undefined : target.id,
                      expected_stock:
                        target === "new" ? undefined : target.stock,
                    },
                    "Producto guardado.",
                  )
                }
                onArchive={(id) =>
                  void mutate(
                    rutas.guardarPieza,
                    { id, archive: true },
                    "Producto archivado.",
                  )
                }
              />
            )}
            {tab === "orders" && (
              <SellerOrders
                orders={data.orders}
                busy={busy}
                onChangeStatus={(id, status) =>
                  void mutate(
                    rutas.estadoPedido,
                    { id, status },
                    "Estado actualizado.",
                  )
                }
              />
            )}
            {tab === "sales" && <SellerSales orders={data.orders} />}
          </div>
        </div>
      )}
    </div>
  );
}
