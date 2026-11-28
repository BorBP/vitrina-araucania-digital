import type { Metadata } from "next";
import Link from "next/link";
import photos from "@/data/fotos-creditos.json";

export const metadata: Metadata = { title: "Créditos fotográficos" };

export default function PhotosPage() {
  return (
    <div className="wrap interior photo-credits">
      <p className="breadcrumbs">
        <Link href="/">Inicio</Link> / <span>Créditos fotográficos</span>
      </p>
      <header className="page-heading">
        <h1>Créditos fotográficos</h1>
        <p>Las fotografías del catálogo y de los locales de muestra son referenciales. Los archivos WebP se publican con su licencia original y pueden tener recortes o cambios de tamaño.</p>
      </header>
      <div className="credit-list">
        {photos.map((photo) => (
          <article className="surface" key={photo.source}>
            <h2><a href={photo.source}>{photo.title}</a></h2>
            <p>{photo.author}</p>
            <p>{photo.licenseUrl ? <a href={photo.licenseUrl}>{photo.license}</a> : photo.license}</p>
            <p className="credit-files">{photo.files.join(", ")}</p>
          </article>
        ))}
      </div>
    </div>
  );
}
