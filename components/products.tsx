"use client";

import Link from "next/link";
import { ArrowRight, CircleHelp, ShoppingBag, Star } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { emit } from "@/lib/client";
import {
  clp,
  type Category,
  type Product,
  type Recommendation,
} from "@/lib/types";
import { useStore } from "./shell";

export function CategoryCards({ categories }: { categories: Category[] }) {
  return (
    <div className="category-grid">
      {categories.map((cat) => (
        <Link
          key={cat.id}
          href={"/locales?sector=" + encodeURIComponent(cat.name)}
          className="department-card"
        >
          <img
            src={"/fotos/rubro-" + cat.slug + ".webp"}
            alt=""
            loading="lazy"
            decoding="async"
            fetchPriority="low"
            width="240"
            height="156"
          />
          <span>
            {cat.name} <ArrowRight size={14} aria-hidden="true" />
          </span>
        </Link>
      ))}
    </div>
  );
}
export function ProductCard({
  product: p,
  recommendation,
  priority = false,
}: {
  product: Product;
  recommendation?: Recommendation;
  priority?: boolean;
}) {
  const { add } = useStore();
  const card = useRef<HTMLElement>(null);
  const [showDetail, setShowDetail] = useState(false);
  const isRecommended = Boolean(recommendation);
  useEffect(() => {
    if (!isRecommended || !card.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          emit("rec_impression", p.id);
          observer.disconnect();
        }
      },
      { threshold: 0.4 },
    );
    observer.observe(card.current);
    return () => observer.disconnect();
  }, [isRecommended, p.id]);
  const click = () => {
    if (recommendation) emit("rec_click", p.id);
  };
  const detail = p.images.find((src) => src !== p.image);
  return (
    <article className="product-card" ref={card}>
      <Link
        href={"/producto/" + p.slug}
        onClick={click}
        onMouseEnter={() => detail && setShowDetail(true)}
        onFocus={() => detail && setShowDetail(true)}
        className="product-image"
      >
        <img
          src={p.image}
          alt={p.name}
          loading={priority ? "eager" : "lazy"}
          decoding={priority ? "sync" : "async"}
          fetchPriority={priority ? "high" : "low"}
          width="640"
          height="640"
        />
        {detail && showDetail && (
          <img
            className="product-hover"
            src={detail}
            alt=""
            loading="lazy"
            decoding="async"
            width="640"
            height="640"
          />
        )}
        {p.stock > 0 && p.stock <= 3 && (
          <span className="badge scarcity">Últimas unidades</span>
        )}
        {p.stock === 0 && <span className="badge">Agotado</span>}
      </Link>
      <div className="product-card-body">
        <Link
          href={"/producto/" + p.slug}
          onClick={click}
          className="piece-title"
        >
          {p.name}
        </Link>
        <Link
          className="piece-location"
          href={"/locales/" + p.seller_id}
          title={"Local " + p.seller.local_number + " · " + p.seller.name}
        >
          Local {p.seller.local_number} · {p.seller.name}
        </Link>
        {p.rating_count > 0 && (
          <span
            className="piece-rating"
            aria-label={
              p.recent_rating.toFixed(1) +
              " de 5 estrellas, " +
              p.rating_count +
              " valoraciones"
            }
          >
            <Star size={13} aria-hidden="true" />
            {p.recent_rating.toLocaleString("es-CL", {
              maximumFractionDigits: 1,
            })}
            <span>({p.rating_count})</span>
          </span>
        )}
        <div className="piece-price">
          <strong>{clp(p.price)}</strong>
          {p.reference_price !== null && (
            <del title="Precio de referencia">{clp(p.reference_price)}</del>
          )}
          <button
            className="bag-add"
            onClick={() => add(p)}
            disabled={!p.stock}
            aria-label={"Agregar " + p.name + " al carrito"}
          >
            <ShoppingBag size={17} />
          </button>
        </div>
        {recommendation && (
          <details className="explain">
            <summary>
              <CircleHelp size={14} /> ¿Por qué te lo recomendamos?
            </summary>
            <dl>
              {(
                [
                  ["Contenido", "content"],
                  ["Afinidad con usuarios", "collaborative"],
                  ["Popularidad", "popularity"],
                  ["Puntaje final", "total"],
                ] as const
              ).map(([label, key]) => (
                <div key={key}>
                  <dt>{label}</dt>
                  <dd>
                    {recommendation.scores[key].toLocaleString("es-CL", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </dd>
                </div>
              ))}
            </dl>
          </details>
        )}
      </div>
    </article>
  );
}
export function ProductGrid({
  products,
  eagerCount = 0,
}: {
  products: Product[];
  eagerCount?: number;
}) {
  return (
    <div className="product-grid">
      {products.map((p, index) => (
        <ProductCard product={p} key={p.id} priority={index < eagerCount} />
      ))}
    </div>
  );
}
export function SectionHeading({
  title,
  action,
  href,
}: {
  title: string;
  action?: string;
  href?: string;
}) {
  return (
    <div className="section-heading">
      <h2>{title}</h2>
      {action && href && (
        <Link className="arrow-link" href={href}>
          {action} <ArrowRight size={17} />
        </Link>
      )}
    </div>
  );
}
