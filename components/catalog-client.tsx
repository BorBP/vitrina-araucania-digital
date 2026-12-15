"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Search, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { ProductGrid } from "@/components/products";
import { ErrorState, Loading } from "@/components/shell";
import { useResource } from "@/lib/client";
import { rutas, type CatalogResponse } from "@/lib/contrato";

/** Catálogo con filtros e hidratación directa desde el servidor sin flash de carga. */
export function CatalogClient({
  initialQuery,
  initialData,
}: {
  initialQuery: string;
  initialData: CatalogResponse;
}) {
  const router = useRouter();
  const query = initialQuery;
  const params = new URLSearchParams(query);
  const { data, error } = useResource(
    rutas.catalogo(query),
    rutas.catalogo(initialQuery),
    initialData,
  );
  const [page, setPage] = useState({ query, count: 12 });
  const count = page.query === query ? page.count : 12;
  const activeCategory = data?.categories.find(
    (c) => c.slug === params.get("category"),
  );
  const activeSeller = data?.sellers.find((s) => s.id === params.get("seller"));
  function apply(form: FormData) {
    const next = new URLSearchParams();
    for (const [key, val] of form)
      if (typeof val === "string" && val.trim()) next.set(key, val.trim());
    if (params.get("sort")) next.set("sort", params.get("sort")!);
    router.push("/catalogo?" + next.toString());
  }
  return (
    <div className="wrap interior">
      <p className="breadcrumbs">
        <Link href="/">Inicio</Link> /{" "}
        {activeCategory ? (
          <>
            <Link href="/catalogo">Catálogo</Link> /{" "}
            <span>{activeCategory.name}</span>
          </>
        ) : (
          <span>Catálogo</span>
        )}
      </p>
      <div className="page-heading">
        <h1>
          {activeSeller?.name ??
            activeCategory?.name ??
            "Catálogo de artesanía"}
        </h1>
        <p>
          {activeSeller
            ? activeSeller.story
            : (activeCategory?.description ??
              "Piezas hechas a mano por los locales de La Araucanía.")}
        </p>
      </div>
      <div className="catalog-layout">
        <details className="catalog-filter" open>
          <summary>
            <SlidersHorizontal size={19} /> Filtros
          </summary>
          <form
            key={query + (data ? "|loaded" : "")}
            onSubmit={(e) => {
              e.preventDefault();
              apply(new FormData(e.currentTarget));
            }}
          >
            <label>
              Buscar
              <input
                name="q"
                placeholder="Pieza, local o material"
                defaultValue={params.get("q") ?? ""}
              />
            </label>
            <label>
              Categoría
              <select
                name="category"
                defaultValue={params.get("category") ?? ""}
              >
                <option value="">Todas</option>
                {data?.categories.map((c) => (
                  <option key={c.id} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="range">
              <label>
                Desde ($)
                <input
                  type="number"
                  min="0"
                  name="min"
                  placeholder="0"
                  defaultValue={params.get("min") ?? ""}
                />
              </label>
              <label>
                Hasta ($)
                <input
                  type="number"
                  min="0"
                  name="max"
                  placeholder="50.000"
                  defaultValue={params.get("max") ?? ""}
                />
              </label>
            </div>
            <label>
              Material
              <select
                name="material"
                defaultValue={params.get("material") ?? ""}
              >
                <option value="">Todos</option>
                {data?.materials.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Comuna
              <select name="commune" defaultValue={params.get("commune") ?? ""}>
                <option value="">Todas</option>
                {data &&
                  [...new Set(data.sellers.map((s) => s.commune))]
                    .sort((a, b) => a.localeCompare(b, "es"))
                    .map((c) => <option key={c}>{c}</option>)}
              </select>
            </label>
            <label>
              Local
              <select name="seller" defaultValue={params.get("seller") ?? ""}>
                <option value="">Todos</option>
                {data?.sellers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Pasillo
              <select name="sector" defaultValue={params.get("sector") ?? ""}>
                <option value="">Todos los rubros</option>
                {data &&
                  [...new Set(data.sellers.map((local) => local.sector))]
                    .sort((a, b) => a.localeCompare(b, "es-CL"))
                    .map((sector) => <option key={sector}>{sector}</option>)}
              </select>
            </label>
            <label className="check-row">
              <input
                type="checkbox"
                name="historical"
                value="1"
                defaultChecked={params.get("historical") === "1"}
              />{" "}
              Locatarios del Mercado
            </label>
            <button className="button primary" type="submit">
              <Search size={17} /> Aplicar filtros
            </button>
            {query && (
              <Link href="/catalogo" className="text-button centered">
                Limpiar filtros
              </Link>
            )}
          </form>
        </details>
        <section
          className="catalog-results"
          aria-label="Resultados del catálogo"
        >
          <div className="result-header">
            <p>
              {data
                ? data.products.length +
                  (data.products.length === 1
                    ? " pieza encontrada"
                    : " piezas encontradas")
                : "Buscando piezas"}
            </p>
            <label>
              Ordenar por
              <select
                value={params.get("sort") ?? ""}
                onChange={(e) => {
                  const n = new URLSearchParams(query);
                  if (e.target.value) n.set("sort", e.target.value);
                  else n.delete("sort");
                  router.push("/catalogo?" + n.toString());
                }}
              >
                <option value="">Popularidad</option>
                <option value="price_asc">Menor precio</option>
                <option value="price_desc">Mayor precio</option>
              </select>
            </label>
          </div>
          {error ? (
            <ErrorState text={error} />
          ) : !data ? (
            <Loading />
          ) : data.products.length ? (
            <>
              <ProductGrid
                products={data.products.slice(0, count)}
                eagerCount={1}
              />
              {count < data.products.length && (
                <div className="load-more">
                  <button
                    className="button secondary"
                    onClick={() => setPage({ query, count: count + 12 })}
                  >
                    Ver más piezas <ArrowRight size={17} />
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="empty">
              <Search />
              <h2>Sin resultados</h2>
              <p>Prueba con otra búsqueda o ajusta tus filtros.</p>
              <Link className="button secondary" href="/catalogo">
                Ver todo el catálogo
              </Link>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
