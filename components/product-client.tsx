"use client";

import Link from "next/link";
import {
  ArrowRight,
  ChevronDown,
  Facebook,
  Link2,
  MapPin,
  MessageCircle,
  PackageCheck,
  Share2,
  ShoppingBag,
  Star,
  Truck,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import { LocalBadge } from "@/components/locales";
import { ProductModel } from "@/components/product-model";
import {
  ProductCard,
  ProductGrid,
  SectionHeading,
} from "@/components/products";
import { ErrorState, Loading, useStore } from "@/components/shell";
import { emit, useResource } from "@/lib/client";
import { SHIPPING_THRESHOLD } from "@/lib/comercio";
import { rutas, type ProductDetail as ProductDetailData } from "@/lib/contrato";
import { clp, type Product, type Recommendation } from "@/lib/types";

/** Ficha interactiva de producto con hidratación inicial desde el servidor. */
export function ProductClient({
  slug,
  initialData,
}: {
  slug: string;
  initialData: ProductDetailData | null;
}) {
  const path = rutas.ficha(slug);
  const { data, error } = useResource(
    path,
    initialData ? path : undefined,
    initialData ?? undefined,
  );
  const productId = data?.product.id;
  const { user } = useStore();
  useEffect(() => {
    if (productId) emit("view", productId);
  }, [productId, user?.id]);
  if (error)
    return (
      <div className="wrap interior">
        <ErrorState text={error} />
        <Link className="arrow-link" href="/catalogo">
          Volver al catálogo <ArrowRight size={17} />
        </Link>
      </div>
    );
  if (!data) return <Loading />;
  return <ProductDetail key={productId} {...data} />;
}

function ProductDetail({
  product: p,
  similar,
  recommended,
  alsoBought,
}: {
  product: Product;
  similar: Product[];
  recommended: Recommendation[];
  alsoBought: Product[];
}) {
  const [image, setImage] = useState(0);
  const [count, setCount] = useState(1);
  const [share, setShare] = useState(false);
  const { add, notify, cart } = useStore();
  const images = [...new Set([p.image, ...p.images])];
  const activeImage = images[image] ?? p.image;
  const remaining =
    p.stock - (cart.find((line) => line.product.id === p.id)?.quantity ?? 0);
  const sharedUrl =
    typeof window === "undefined"
      ? ""
      : encodeURIComponent(window.location.href);
  const sharedTitle = encodeURIComponent(p.name + " · Vitrina Araucanía");
  return (
    <div className="wrap interior product-detail">
      <p className="breadcrumbs">
        <Link href="/">Inicio</Link> / <Link href="/catalogo">Catálogo</Link> /{" "}
        <Link href={"/catalogo?category=" + p.category.slug}>
          {p.category.name}
        </Link>{" "}
        / <span>{p.name}</span>
      </p>
      <div className="detail-grid">
        <section className="gallery" aria-label="Galería del producto">
          <img
            className="gallery-main"
            src={activeImage}
            width={800}
            height={800}
            fetchPriority={image === 0 ? "high" : undefined}
            alt={p.name + (image ? ", detalle" : "")}
          />
          {images.length > 1 && (
            <div className="gallery-thumbs">
              {images.map((src, index) => (
                <button
                  type="button"
                  key={src}
                  aria-pressed={image === index}
                  onClick={() => setImage(index)}
                  aria-label={"Ver foto " + (index + 1)}
                >
                  <img src={src} width={65} height={54} alt="" />
                </button>
              ))}
            </div>
          )}
          <div className="product-information">
            <details open>
              <summary>
                Descripción <ChevronDown size={17} />
              </summary>
              <p>{p.description}</p>
            </details>
            <details>
              <summary>
                Materiales <ChevronDown size={17} />
              </summary>
              <p>{p.material}</p>
            </details>
            <details>
              <summary>
                Despacho y retiro <ChevronDown size={17} />
              </summary>
              <p>
                Despacho a todo Chile. El envío es gratis para compras sobre{" "}
                {clp(SHIPPING_THRESHOLD)} por local. También puedes coordinar el
                retiro con el local.
              </p>
            </details>
            <details>
              <summary>
                Reseñas ({p.rating_count}) <ChevronDown size={17} />
              </summary>
              <p>
                {p.rating_count
                  ? "Promedio de valoraciones recientes: " +
                    p.recent_rating.toLocaleString("es-CL", {
                      maximumFractionDigits: 1,
                    }) +
                    " de 5."
                  : "Esta pieza aún no tiene valoraciones recientes."}
              </p>
              <Link className="arrow-link" href="/pedidos">
                Valorar una compra <ArrowRight size={15} />
              </Link>
            </details>
          </div>
        </section>
        <section className="detail-copy" aria-label="Información de compra">
          <p className="eyebrow">{p.category.name}</p>
          <h1>{p.name}</h1>
          <Link className="shop-link" href={"/locales/" + p.seller_id}>
            <MapPin size={16} /> Local {p.seller.local_number} · {p.seller.name}{" "}
            · {p.seller.commune} <ArrowRight size={15} />
          </Link>
          <div className="detail-price">
            <strong>{clp(p.price)}</strong>
            {p.reference_price !== null && (
              <span>
                Precio de referencia <del>{clp(p.reference_price)}</del>
              </span>
            )}
          </div>
          {p.rating_count > 0 && (
            <p className="signal rating">
              <Star size={16} />{" "}
              {p.recent_rating.toLocaleString("es-CL", {
                maximumFractionDigits: 1,
              })}{" "}
              de 5 · {p.rating_count}{" "}
              {p.rating_count === 1
                ? "valoración reciente"
                : "valoraciones recientes"}
            </p>
          )}
          <p className={p.stock > 0 && p.stock <= 3 ? "signal low" : "signal"}>
            <PackageCheck size={18} />{" "}
            {!p.stock
              ? "Agotado"
              : p.stock <= 3
                ? "Quedan " + p.stock + " unidades"
                : p.stock + " unidades disponibles"}
          </p>
          {p.weekly_buyers > 0 && (
            <p className="signal">
              <Users size={17} />{" "}
              {p.weekly_buyers === 1
                ? "1 persona compró"
                : p.weekly_buyers + " personas compraron"}{" "}
              esta pieza en los últimos 7 días
            </p>
          )}
          <div className="purchase-actions">
            {remaining > 0 && (
              <label className="count-label">
                Cantidad
                <select
                  value={Math.min(count, remaining, 20)}
                  onChange={(e) => setCount(Number(e.target.value))}
                >
                  {Array.from({ length: Math.min(remaining, 20) }, (_, i) => (
                    <option key={i}>{i + 1}</option>
                  ))}
                </select>
              </label>
            )}
            <button
              className="button primary"
              disabled={remaining <= 0}
              onClick={() => add(p, Math.min(count, remaining, 20))}
            >
              <ShoppingBag size={19} />{" "}
              {remaining <= 0 && p.stock > 0
                ? "Stock en tu carrito"
                : "Agregar al carrito"}
            </button>
          </div>
          <p className="shipping-note">
            <Truck size={18} /> Despacho gratis desde {clp(SHIPPING_THRESHOLD)}{" "}
            por local.
          </p>
          <div className="actions">
            {p.model_url && (
              <ProductModel model={p.model_url} name={p.name} image={p.image} />
            )}
            <button
              className="button secondary"
              type="button"
              aria-expanded={share}
              onClick={() => setShare(!share)}
            >
              <Share2 size={17} /> Compartir
            </button>
          </div>
          {share && (
            <div className="share-links" aria-label="Opciones para compartir">
              <a
                className="button small secondary"
                target="_blank"
                rel="noreferrer"
                href={"https://wa.me/?text=" + sharedTitle + "%20" + sharedUrl}
              >
                <MessageCircle size={15} /> WhatsApp
              </a>
              <a
                className="button small secondary"
                target="_blank"
                rel="noreferrer"
                href={
                  "https://www.facebook.com/sharer/sharer.php?u=" + sharedUrl
                }
              >
                <Facebook size={15} /> Facebook
              </a>
              <a
                className="button small secondary"
                target="_blank"
                rel="noreferrer"
                href={
                  "https://twitter.com/intent/tweet?text=" +
                  sharedTitle +
                  "&url=" +
                  sharedUrl
                }
              >
                X
              </a>
              <button
                className="button small secondary"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(window.location.href);
                    notify("Enlace copiado.");
                  } catch {
                    notify("No pudimos copiar el enlace.");
                  }
                }}
              >
                <Link2 size={15} /> Copiar enlace
              </button>
            </div>
          )}
        </section>
      </div>
      <section className="detail-story">
        <img
          src={p.seller.image}
          width={880}
          height={550}
          alt={"Fotografía de referencia del rubro " + p.seller.sector}
        />
        <div>
          <p className="eyebrow">
            <MapPin size={16} /> {p.seller.commune}
          </p>
          <h2>Historia del Local {p.seller.local_number}</h2>
          <p>
            <LocalBadge local={p.seller} />
          </p>
          <p>{p.seller.story}</p>
          <Link className="arrow-link" href={"/locales/" + p.seller_id}>
            Ver piezas de {p.seller.name} <ArrowRight size={17} />
          </Link>
        </div>
      </section>
      {recommended.length > 0 && (
        <section className="section product-recommendations">
          <SectionHeading title="Recomendado para ti" />
          <div className="product-grid">
            {recommended.map((entry) => (
              <ProductCard
                key={entry.product.id}
                product={entry.product}
                recommendation={entry}
              />
            ))}
          </div>
        </section>
      )}
      {similar.length > 0 && (
        <section className="section">
          <SectionHeading title="Similares" />
          <ProductGrid products={similar} />
        </section>
      )}
      {alsoBought.length > 0 && (
        <section className="section">
          <SectionHeading title="Quienes compraron esto también…" />
          <ProductGrid products={alsoBought} />
        </section>
      )}
    </div>
  );
}
