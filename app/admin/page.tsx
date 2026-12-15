"use client";

import Link from "next/link";
import {
  Activity,
  ArrowRight,
  ChartNoAxesColumn,
  CreditCard,
  MousePointer2,
  Store,
  ShoppingBag,
  Target,
  Users,
} from "lucide-react";
import { ErrorState, Loading, useStore } from "@/components/shell";
import { useResource } from "@/lib/client";
import { rutas } from "@/lib/contrato";
import type { Analytics } from "@/lib/algorithms";
import { clp } from "@/lib/types";

const percent = (value: number) =>
  value.toLocaleString("es-CL", { maximumFractionDigits: 1, style: "percent" });
export default function AdminPage() {
  const { user, ready } = useStore();
  const { data, error } = useResource(
    user?.role === "admin" ? rutas.admin : null,
  );
  return (
    <div className="wrap interior panel-page admin-page">
      <p className="breadcrumbs">
        <Link href="/">Inicio</Link> / <span>Administración</span>
      </p>
      <div className="page-heading">
        <p className="eyebrow">
          <Activity size={17} /> Desempeño de la vitrina
        </p>
        <h1>Panel de administración</h1>
        <p>Actividad de los últimos 30 días y segmentación de clientes.</p>
      </div>
      {!ready ? (
        <Loading />
      ) : user?.role !== "admin" ? (
        <div className="empty">
          <p>Ingresa con una cuenta de administrador.</p>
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
          <nav
            className="dashboard-sidebar"
            aria-label="Secciones de administración"
          >
            <p>Administración</p>
            <a href="#indicadores">
              <Activity size={17} /> Indicadores
            </a>
            <a href="#segmentos">
              <Users size={17} /> Segmentos
            </a>
            <a href="#ventas">
              <ChartNoAxesColumn size={17} /> Ventas
            </a>
            <a href="#conversion">
              <Target size={17} /> Recorrido de compra
            </a>
          </nav>
          <div className="dashboard-body">
            <Dashboard data={data} />
          </div>
        </div>
      )}
    </div>
  );
}

function Dashboard({ data }: { data: Analytics }) {
  const cards = [
    {
      label: "Locatarios reactivados digitalmente",
      value: data.reactivated,
      note:
        "Con al menos una venta · " +
        data.historicalSellers +
        " locales históricos",
      Icon: Store,
    },
    {
      label: "Conversión",
      value: percent(data.conversion),
      note: "Meta de la evaluación: 2 %",
      Icon: Target,
    },
    {
      label: "Abandono de carrito",
      value: percent(data.abandonment),
      note: data.carts + " sesiones con carrito",
      Icon: ShoppingBag,
    },
    {
      label: "CTR de recomendaciones",
      value: percent(data.ctr),
      note: data.clicks + " clics · " + data.impressions + " impresiones",
      Icon: MousePointer2,
    },
    {
      label: "Ticket promedio",
      value: clp(data.ticket),
      note: "Total por pedido de local",
      Icon: CreditCard,
    },
    {
      label: "Comisión acumulada",
      value: clp(data.commission),
      note: "10 % sobre el subtotal de piezas",
      Icon: ChartNoAxesColumn,
    },
  ];
  const max = Math.max(1, ...data.daily.map((d) => d.sales));
  const funnel = [
    ["Sesiones", data.sessions],
    ["Con carrito", data.carts],
    ["Con compra", data.purchases],
  ] as const;
  return (
    <>
      <div id="indicadores" className="kpi-grid">
        {cards.map(({ label, value, note, Icon }) => (
          <article className="surface kpi" key={label}>
            <Icon size={19} />
            <span>{label}</span>
            <strong>{value}</strong>
            <small>{note}</small>
          </article>
        ))}
      </div>
      <section id="segmentos" className="surface chart segment-chart">
        <header>
          <div>
            <p className="eyebrow">
              <Users size={17} /> Modelo K-Means · RFM
            </p>
            <h2>Segmentos de clientes</h2>
            <p className="muted">
              K-means sobre recencia, frecuencia y monto de compras de los
              últimos 90 días.
            </p>
          </div>
        </header>
        {data.segments.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Segmento</th>
                  <th>Clientes</th>
                  <th>Última compra</th>
                  <th>Pedidos por cliente</th>
                  <th>Gasto por cliente</th>
                </tr>
              </thead>
              <tbody>
                {data.segments.map((group) => (
                  <tr key={group.name}>
                    <td>
                      <strong>{group.name}</strong>
                    </td>
                    <td>{group.customers}</td>
                    <td>{group.recency} días</td>
                    <td>{group.frequency.toLocaleString("es-CL")}</td>
                    <td>{clp(group.monetary)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p>Aún no hay compras suficientes para calcular los segmentos.</p>
        )}
      </section>
      <div className="chart-grid">
        <section id="ventas" className="surface chart">
          <header>
            <div>
              <p className="eyebrow">Últimos 14 días</p>
              <h2>Ventas diarias</h2>
            </div>
            <span className="chart-legend">
              <i /> Pesos chilenos
            </span>
          </header>
          <div
            className="daily-chart"
            aria-label="Ventas diarias en pesos chilenos"
          >
            {data.daily.map((day, i) => (
              <div
                key={day.date}
                title={
                  day.date +
                  ": " +
                  clp(day.sales) +
                  ", " +
                  day.orders +
                  " pedidos"
                }
              >
                <span
                  className="bar"
                  style={{ height: Math.max(1, (day.sales / max) * 100) + "%" }}
                >
                  <span className="sr-only">
                    {day.date}: {clp(day.sales)}
                  </span>
                </span>
                <small>
                  {i % 3 === 0 || i === data.daily.length - 1 ? day.date : ""}
                </small>
              </div>
            ))}
          </div>
        </section>
        <section id="conversion" className="surface chart funnel">
          <header>
            <div>
              <p className="eyebrow">Últimos 30 días</p>
              <h2>Recorrido de compra</h2>
            </div>
          </header>
          {funnel.map(([label, count]) => (
            <div className="funnel-row" key={label}>
              <p>
                <span>{label}</span>
                <strong>{count}</strong>
              </p>
              <progress
                value={count}
                max={Math.max(1, data.sessions)}
                aria-label={label}
              />
            </div>
          ))}
        </section>
      </div>
    </>
  );
}
