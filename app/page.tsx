"use client";

import Link from "next/link";
import { ArrowRight, Landmark } from "lucide-react";
import { LocalCard } from "@/components/locales";
import {
  CategoryCards,
  ProductCard,
  ProductGrid,
  SectionHeading,
} from "@/components/products";
import { ErrorState, Loading, useStore } from "@/components/shell";
import { useResource } from "@/lib/client";
import type { Category, Product, Recommendation, Seller } from "@/lib/types";

export default function Home() {
  const { user, ready } = useStore();
  const { data, error } = useResource<{
    categories: Category[];
    sellers: Seller[];
    popular: Product[];
    recommended: Recommendation[];
  }>(ready ? "home" + (user ? "?identity=" + user.id : "") : null);

  return (
    <>
      <section className="wrap market-banner">
        <div className="market-hero">
          <div className="market-hero-copy">
            <p className="eyebrow">
              <Landmark size={16} /> Mercado de Temuco
            </p>
            <h1>
              Artesanía de
              <br />
              La Araucanía
            </h1>
            <p>
              Una vitrina digital para los locales de artesanía del Mercado
              Municipal de Temuco, tras el incendio de 2016.
            </p>
            <Link href="/locales" className="button primary">
              Recorre los locales <ArrowRight size={17} />
            </Link>
          </div>
          <img
            src="/art/portada-mercado.svg"
            width="720"
            height="550"
            alt="Ilustración de locales con tejidos, platería y cestería en un pasillo de mercado"
          />
        </div>
      </section>
      {error ? (
        <div className="wrap section">
          <ErrorState text={error} />
        </div>
      ) : !data ? (
        <Loading />
      ) : (
        <>
          <section className="wrap market-categories">
            <SectionHeading
              title="Rubros del Mercado"
              action="Ver todos los locales"
              href="/locales"
            />
            <CategoryCards categories={data.categories} />
          </section>
          <section className="wrap market-section">
            <SectionHeading
              title="Más populares"
              action="Ver catálogo"
              href="/catalogo"
            />
            <ProductGrid products={data.popular} />
          </section>
          <section className="wrap market-section">
            <SectionHeading
              title="Locales con historia"
              action="Ver locatarios del Mercado"
              href="/locales?historical=1"
            />
            <p className="local-context">
              Los locales y sus historias son ejemplos ficticios.
            </p>
            <div className="seller-grid">
              {data.sellers.slice(0, 3).map((local) => (
                <LocalCard local={local} key={local.id} />
              ))}
            </div>
          </section>
          <section className="wrap market-section">
            <SectionHeading
              title="Recomendado para ti"
              action="Elegir mis intereses"
              href="/preferencias"
            />
            <div className="product-grid">
              {data.recommended.map((rec) => (
                <ProductCard
                  key={rec.product.id}
                  product={rec.product}
                  recommendation={rec}
                />
              ))}
            </div>
          </section>
        </>
      )}
    </>
  );
}
