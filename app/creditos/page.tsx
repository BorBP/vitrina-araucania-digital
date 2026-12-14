import type { Metadata } from "next";
import Link from "next/link";
import photos from "@/data/fotos-creditos.json";

export const metadata: Metadata = { title: "Créditos y licencias" };

const recursos = [
  {
    name: "DM Sans",
    author: "The DM Sans Project Authors",
    source: "https://github.com/googlefonts/dm-fonts",
    license: "SIL Open Font License 1.1",
    licenseUrl: "/fonts/dm-sans-OFL.txt",
    files: "public/fonts/dm-sans.woff2, public/fonts/dm-sans-OFL.txt",
  },
  {
    name: "Fraunces",
    author: "The Fraunces Project Authors",
    source: "https://github.com/undercasetype/Fraunces",
    license: "SIL Open Font License 1.1",
    licenseUrl: "/fonts/fraunces-OFL.txt",
    files: "public/fonts/fraunces.woff2, public/fonts/fraunces-OFL.txt",
  },
  {
    name: "Jarrón Volcán (modelo 3D)",
    author: "Modelo procedural original creado para Vitrina Araucanía",
    source: null,
    license: "Licencia MIT del repositorio",
    licenseUrl: null,
    files: "public/modelos/jarron-volcan.glb",
  },
];

export default function PhotosPage() {
  return (
    <div className="wrap interior photo-credits">
      <p className="breadcrumbs">
        <Link href="/">Inicio</Link> / <span>Créditos fotográficos</span>
      </p>
      <header className="page-heading">
        <h1>Créditos fotográficos</h1>
        <p>
          Las fotografías del catálogo y de los locales de muestra son
          referenciales; todos los locales de prueba y sus relatos son
          ficticios. Los archivos WebP se publican con su licencia original y
          pueden tener recortes o cambios de tamaño.
        </p>
      </header>
      <section className="section">
        <div className="section-head">
          <h2>Tipografías y modelo 3D</h2>
        </div>
        <div className="credit-list">
          {recursos.map((recurso) => (
            <article className="surface" key={recurso.name}>
              <h3>
                {recurso.source ? (
                  <a href={recurso.source}>{recurso.name}</a>
                ) : (
                  recurso.name
                )}
              </h3>
              <p>{recurso.author}</p>
              <p>
                {recurso.licenseUrl ? (
                  <a href={recurso.licenseUrl}>{recurso.license}</a>
                ) : (
                  recurso.license
                )}
              </p>
              <p className="credit-files">{recurso.files}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="section">
        <div className="section-head">
          <h2>Fotografías del catálogo</h2>
        </div>
        <div className="credit-list">
          {photos.map((photo) => (
            <article className="surface" key={photo.source}>
              <h3>
                <a href={photo.source}>{photo.title}</a>
              </h3>
              <p>{photo.author}</p>
              <p>
                {photo.licenseUrl ? (
                  <a href={photo.licenseUrl}>{photo.license}</a>
                ) : (
                  photo.license
                )}
              </p>
              <p className="credit-files">{photo.files.join(", ")}</p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
