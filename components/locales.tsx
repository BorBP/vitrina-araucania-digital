import Link from "next/link";
import { ArrowRight, Landmark, MapPin } from "lucide-react";
import { isHistoric, type Seller } from "@/lib/types";

export function LocalBadge({ local }: { local: Seller }) {
  if (!isHistoric(local))
    return local.is_demo ? (
      <span className="local-demo">Local ficticio</span>
    ) : null;
  return (
    <span className="local-seal">
      <Landmark size={14} /> Locatario histórico del Mercado
      {local.is_demo && <small> · Ficticio</small>}
    </span>
  );
}

export function LocalCard({ local }: { local: Seller }) {
  const href = "/locales/" + local.id;
  return (
    <article className="seller-card local-card">
      <Link
        className="local-image"
        href={href}
        aria-label={"Entrar al Local " + local.local_number + ", " + local.name}
      >
        <img
          src={local.image}
          alt={"Fotografía de referencia del rubro " + local.sector}
          loading="lazy"
          decoding="async"
          fetchPriority="low"
          width="800"
          height="500"
        />
        <span className="local-number">Local {local.local_number}</span>
      </Link>
      <div>
        <p className="eyebrow">
          <MapPin size={14} /> {local.sector} · {local.commune}
        </p>
        <h3>{local.name}</h3>
        <p>
          <LocalBadge local={local} />
        </p>
        <p>{local.story}</p>
        <Link className="arrow-link" href={href}>
          Entrar al local <ArrowRight size={16} />
        </Link>
      </div>
    </article>
  );
}
