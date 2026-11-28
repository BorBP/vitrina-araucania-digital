"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Landmark, Map, Search } from "lucide-react";
import { Suspense } from "react";
import { LocalCard } from "@/components/locales";
import { ErrorState, Loading } from "@/components/shell";
import { useResource } from "@/lib/client";
import type { Seller } from "@/lib/types";

export default function LocalesPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Locales />
    </Suspense>
  );
}

function Locales() {
  const params = useSearchParams();
  const { data, error } = useResource<{ locales: Seller[]; sectors: string[] }>(
    "locales?" + params.toString(),
  );
  function update(key: string, value: string) {
    const next = new URLSearchParams(window.location.search);
    if (value) next.set(key, value);
    else next.delete(key);
    window.history.pushState(
      null,
      "",
      "/locales" + (next.size ? "?" + next : ""),
    );
  }
  return (
    <div className="wrap interior">
      <p className="breadcrumbs">
        <Link href="/">Inicio</Link> / <span>Locales</span>
      </p>
      <div className="page-heading">
        <p className="eyebrow">
          <Map size={17} /> MERCADO DE TEMUCO
        </p>
        <h1>Recorre los locales</h1>
        <p>
          Elige un pasillo por rubro y entra a un local para conocer su historia
          y sus piezas.
        </p>
      </div>
      <div className="surface local-filters">
        <label>
          Pasillo
          <select
            value={params.get("sector") ?? ""}
            onChange={(e) => update("sector", e.target.value)}
          >
            <option value="">Todos los rubros</option>
            {data?.sectors.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label className="check-row">
          <input
            type="checkbox"
            checked={params.get("historical") === "1"}
            onChange={(e) => update("historical", e.target.checked ? "1" : "")}
          />
          <Landmark size={16} /> Locatarios del Mercado
        </label>
        <Link className="arrow-link" href="/catalogo">
          Ver todos los productos →
        </Link>
      </div>
      {error ? (
        <ErrorState text={error} />
      ) : !data ? (
        <Loading />
      ) : !data.locales.length ? (
        <div className="empty">
          <Search />
          <h2>Sin locales en este pasillo</h2>
          <Link className="button secondary" href="/locales">
            Ver todos los locales
          </Link>
        </div>
      ) : (
        <>
          <p className="local-context">
            {data.locales.length}{" "}
            {data.locales.length === 1 ? "local" : "locales"}
            {data.locales.some((local) => local.is_demo) &&
              " · Los locales de muestra, sus números y sus relatos son ficticios."}
          </p>
          <div className="seller-grid">
            {data.locales.map((local) => (
              <LocalCard key={local.id} local={local} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
