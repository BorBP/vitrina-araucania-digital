"use client";

import Link from "next/link";
import {
  ArrowDown,
  ArrowRight,
  Bookmark,
  ShoppingBasket,
  CircleHelp,
  Coffee,
  Gem,
  Layers,
  Music2,
  Scissors,
  MapPin,
  ShoppingBag,
  Sparkles,
  Sprout,
  TrendingUp,
} from "lucide-react";
import { useEffect, useRef } from "react";
import { api, emit } from "@/lib/client";
import {
  clp,
  type Category,
  type Product,
  type Recommendation,
} from "@/lib/types";
import { useStore } from "./shell";

const categoryIcons = [
  Layers,
  Gem,
  Coffee,
  Sprout,
  Scissors,
  ShoppingBasket,
  Music2,
  Bookmark,
];
export function CategoryIcon({
  index,
  size = 24,
}: {
  index: number;
  size?: number;
}) {
  const Icon = categoryIcons[index % categoryIcons.length];
  return <Icon size={size} strokeWidth={1.55} aria-hidden="true" />;
}
export function CategoryCards({ categories }: { categories: Category[] }) {
  return (
    <div className="category-grid">
      {categories.map((cat, index) => (
        <Link
          key={cat.id}
          href={"/locales?sector=" + encodeURIComponent(cat.name)}
          className="category-card"
          style={{ "--category": cat.color } as React.CSSProperties}
        >
          <span className="category-icon">
            <CategoryIcon index={index} />
          </span>
          <span>
            <strong>{cat.name}</strong>
          </span>
          <ArrowRight size={16} className="category-arrow" />
        </Link>
      ))}
    </div>
  );
}
export function ProductCard({
  product: p,
  recommendation,
}: {
  product: Product;
  recommendation?: Recommendation;
}) {
  const { add } = useStore();
  const card = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!recommendation || !card.current) return;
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
  }, [Boolean(recommendation), p.id]);
  const click = () => {
    if (recommendation)
      void api("events", { kind: "rec_click", product_id: p.id }).catch(
        () => {},
      );
  };
  return (
    <article className="product-card" ref={card}>
      <Link
        href={"/producto/" + p.slug}
        onClick={click}
        className="product-image"
      >
        <img src={p.image} alt={p.name} loading="lazy" />
        {p.stock > 0 && p.stock <= 3 && (
          <span className="badge scarcity">Quedan {p.stock}</span>
        )}
        {p.stock === 0 && <span className="badge">Agotado</span>}
      </Link>
      <div className="product-card-body">
        <small className="product-category">{p.category.name}</small>
        <Link
          href={"/producto/" + p.slug}
          onClick={click}
          className="piece-title"
        >
          {p.name}
        </Link>
        <span className="piece-location">
          <MapPin size={13} /> Local {p.seller.local_number} · {p.seller.name}
        </span>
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
export function ProductGrid({ products }: { products: Product[] }) {
  return (
    <div className="product-grid">
      {products.map((p) => (
        <ProductCard product={p} key={p.id} />
      ))}
    </div>
  );
}
export function SectionHeading({
  icon,
  label,
  title,
  action,
  href,
}: {
  icon?: "sparkles" | "trend" | "down";
  label?: string;
  title: string;
  action?: string;
  href?: string;
}) {
  const Icon =
    icon === "sparkles" ? Sparkles : icon === "trend" ? TrendingUp : ArrowDown;
  return (
    <div className="section-heading">
      <div>
        {label && (
          <p className="eyebrow">
            {icon && <Icon size={15} />}
            {label}
          </p>
        )}
        <h2>{title}</h2>
      </div>
      {action && href && (
        <Link className="arrow-link" href={href}>
          {action} <ArrowRight size={17} />
        </Link>
      )}
    </div>
  );
}
