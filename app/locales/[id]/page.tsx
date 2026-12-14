"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowRight, MapPin } from "lucide-react";
import { LocalBadge } from "@/components/locales";
import { ProductGrid } from "@/components/products";
import { ErrorState, Loading } from "@/components/shell";
import { useResource } from "@/lib/client";
import { rutas } from "@/lib/contrato";

export default function LocalProfile() {
  const { id } = useParams<{ id: string }>();
  const { data, error } = useResource(rutas.local(id));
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
          <section
            className="artisan-profile"
            aria-label="Presentación del local"
          >
            <img
              src={local.image}
              alt={"Fotografía de referencia del rubro " + local.sector}
              width="900"
              height="560"
            />
            <div>
              <p className="eyebrow">
                Local {local.local_number} · {local.sector}
              </p>
              <h1>{local.name}</h1>
              <p className="local-place">
                <MapPin size={16} /> {local.commune}
              </p>
              <p>
                <LocalBadge local={local} />
              </p>
              <div className="local-story">
                <h2>Historia del local</h2>
                <p>{local.story}</p>
              </div>
              {local.is_demo && (
                <p className="local-context">
                  Nombre, número e historia ficticios. Fotografía referencial.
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
