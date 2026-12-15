"use client";

import Link from "next/link";
import {
  ArrowRight,
  CreditCard,
  MapPin,
  ShieldCheck,
  Truck,
} from "lucide-react";
import { LocalCard } from "@/components/locales";
import {
  CategoryCards,
  ProductCard,
  ProductGrid,
  SectionHeading,
} from "@/components/products";
import { ErrorState, Loading, useStore } from "@/components/shell";
import { useResource } from "@/lib/client";
import { rutas, type HomeResponse } from "@/lib/contrato";

/** Portada interactiva hidratada con los datos iniciales del servidor. */
export function HomeClient({
  initialData,
  initialUserId,
}: {
  initialData: HomeResponse;
  initialUserId: string | null;
}) {
  const { user, ready } = useStore();
  const initialPath = rutas.inicio(
    initialUserId ? "identity=" + initialUserId : undefined,
  );
  const activePath = ready
    ? rutas.inicio(user ? "identity=" + user.id : undefined)
    : initialPath;
  const { data, error } = useResource(activePath, initialPath, initialData);

  return (
    <>
      <section className="wrap market-banner">
        <div className="market-hero">
          <div className="market-hero-copy">
            <p className="eyebrow">Mercado Municipal de Temuco</p>
            <h1>
              Artesanía de
              <br className="hero-break" /> La Araucanía
            </h1>
            <p>
              Recorre los oficios del Mercado de Temuco en una vitrina que
              recupera la memoria de sus locales tras el incendio de 2016.
            </p>
            <div className="actions">
              <Link href="/catalogo" className="button primary">
                Explorar catálogo <ArrowRight size={17} />
              </Link>
              <Link href="/locales" className="arrow-link">
                Conocer los locales
              </Link>
            </div>
          </div>
          <picture>
            <source
              media="(max-width: 599px)"
              srcSet="/fotos/portada-mercado-800.webp"
            />
            <img
              src="/fotos/portada-mercado.webp"
              width="1200"
              height="690"
              fetchPriority="high"
              alt="Artesanía del sur de Chile"
            />
          </picture>
        </div>
      </section>
      <ul className="wrap trust-bar" aria-label="Opciones de compra">
        <li>
          <CreditCard size={21} />
          <div>
            <strong>Medios de pago</strong>
            <span>Webpay y Mercado Pago</span>
          </div>
        </li>
        <li>
          <Truck size={21} />
          <div>
            <strong>Despacho a todo Chile</strong>
            <span>Chilexpress y Starken</span>
          </div>
        </li>
        <li>
          <MapPin size={21} />
          <div>
            <strong>Retiro en Temuco</strong>
            <span>Disponible según el local</span>
          </div>
        </li>
        <li>
          <ShieldCheck size={21} />
          <div>
            <strong>Compra protegida</strong>
            <span>Pagos simulados en el prototipo</span>
          </div>
        </li>
      </ul>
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
              Relatos de muestra inspirados en el Mercado Municipal de Temuco.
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
