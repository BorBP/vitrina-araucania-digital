"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowRight, MapPin } from "lucide-react";
import { LocalBadge } from "@/components/locales";
import { ProductGrid } from "@/components/products";
import { ErrorState, Loading } from "@/components/shell";
import { useResource } from "@/lib/client";
import type { Product, Seller } from "@/lib/types";

export default function LocalProfile() {
  const { id } = useParams<{ id: string }>();
  const { data, error } = useResource<{ seller: Seller; products: Product[] }>(
    "locales/" + encodeURIComponent(id),
  );
  const local = data?.seller;
  return (
    <div className="wrap interior">
      <p className="breadcrumbs">
        <Link href="/">Inicio</Link> / <Link href="/locales">Locales</Link>
        {local && (
          <>
            {" "}
            / <span>Local {local.local_number}</span>
          </>
        )}
      </p>
      {error ? (
        <ErrorState text={error} />
      ) : !local || !data ? (
        <Loading />
      ) : (
        <>
          <section className="detail-story artisan-profile">
            <img
              src={local.image}
              alt={"Ilustración del Local " + local.local_number}
            />
            <div>
              <p className="eyebrow">
                <MapPin size={17} /> Local {local.local_number} · {local.sector}{" "}
                · {local.commune}
              </p>
              <h1>{local.name}</h1>
              <p>
                <LocalBadge local={local} />
              </p>
              <h2>Historia del local</h2>
              <p>{local.story}</p>
              {local.is_demo && (
                <p className="local-context">
                  Nombre, número e historia creados para este prototipo.
                </p>
              )}
            </div>
          </section>
          <section className="section">
            <h2>Piezas del local</h2>
            {data.products.length ? (
              <ProductGrid products={data.products} />
            ) : (
              <p>Este local aún no tiene piezas publicadas.</p>
            )}
          </section>
          <Link className="arrow-link" href="/locales">
            Volver a los locales <ArrowRight size={16} />
          </Link>
        </>
      )}
    </div>
  );
}
