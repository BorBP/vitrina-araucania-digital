"use client";

import { Star } from "lucide-react";
import { useState } from "react";
import { api } from "@/lib/client";
import { rutas } from "@/lib/contrato";

export function RateItem({ product, name }: { product: string; name: string }) {
  const [rating, setRating] = useState(5);
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <details className="rate-item">
      <summary>
        <Star size={14} /> Valorar
      </summary>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          try {
            await api(rutas.valorar, { product_id: product, rating });
            setFeedback("Valoración guardada.");
          } catch (error) {
            setFeedback((error as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Valoración de {name}
          <select
            value={rating}
            onChange={(event) => setRating(Number(event.target.value))}
          >
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n}>
                {n} de 5
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          className="button small secondary"
          disabled={busy}
        >
          Guardar valoración
        </button>
        {feedback && <p role="status">{feedback}</p>}
      </form>
    </details>
  );
}
