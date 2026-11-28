"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Check, Sparkles } from "lucide-react";
import { Suspense, useState } from "react";
import { CategoryIcon } from "@/components/products";
import { ErrorState, Loading } from "@/components/shell";
import { api, useResource } from "@/lib/client";
import type { Category } from "@/lib/types";

export default function Preferences() {
  return (
    <Suspense fallback={<Loading />}>
      <InterestForm />
    </Suspense>
  );
}

function InterestForm() {
  const { data, error } = useResource<{
    categories: Category[];
    saved: string[];
  }>("interests");
  const [selection, setSelection] = useState<string[] | null>(null);
  const [failed, setFailed] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const query = useSearchParams();
  const returnTo = query.get("next") === "checkout" ? "/checkout" : "/";
  const selected = selection ?? data?.saved ?? [];
  return (
    <div className="wrap interior compact">
      <Link className="breadcrumbs" href={returnTo}>
        ←{" "}
        {returnTo === "/checkout"
          ? "Volver a la compra"
          : "Volver a la vitrina"}
      </Link>
      <div className="page-heading">
        <p className="eyebrow">
          <Sparkles size={16} /> RECOMENDACIONES
        </p>
        <h1>Elige tus intereses</h1>
        <p>
          Selecciona las categorías que te gustaría ver en la portada. Puedes
          cambiarlas cuando quieras.
        </p>
      </div>
      {error ? (
        <ErrorState text={error} />
      ) : !data ? (
        <Loading />
      ) : (
        <>
          <div className="preference-grid">
            {data.categories.map((cat, index) => (
              <button
                type="button"
                key={cat.id}
                aria-pressed={selected.includes(cat.id)}
                className="category-card"
                style={{ "--category": cat.color } as React.CSSProperties}
                onClick={() =>
                  setSelection(
                    selected.includes(cat.id)
                      ? selected.filter((id) => id !== cat.id)
                      : [...selected, cat.id],
                  )
                }
              >
                <span className="category-icon">
                  <CategoryIcon index={index} />
                </span>
                <span>
                  <strong>{cat.name}</strong>
                  <small>{cat.description}</small>
                </span>
                {selected.includes(cat.id) && <Check size={20} />}
              </button>
            ))}
          </div>
          {failed && <ErrorState text={failed} />}
          <div className="actions">
            <button
              className="button primary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await api("interests", { categories: selected });
                  router.push(returnTo);
                } catch (e) {
                  setFailed((e as Error).message);
                  setBusy(false);
                }
              }}
            >
              Guardar intereses <ArrowRight size={18} />
            </button>
            <Link className="button secondary" href={returnTo}>
              {query.has("registro") ? "Omitir por ahora" : "Volver"}
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
