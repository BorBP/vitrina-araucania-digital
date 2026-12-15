"use client";

import Link from "next/link";
import { ArrowRight, MessageCircle, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { rutas, type AssistantResponse } from "@/lib/contrato";
import { clp } from "@/lib/types";

/** Panel flotante del asistente de compras cargado bajo demanda. */
export function AssistantPanel({ onClose }: { onClose: () => void }) {
  const [message, setMessage] = useState("");
  const [turns, setTurns] = useState<
    { question: string; reply: AssistantResponse }[]
  >([]);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (
        event.key === "Escape" &&
        !event.defaultPrevented &&
        !document.querySelector("dialog[open]")
      ) {
        event.preventDefault();
        onClose();
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  async function ask(question: string) {
    if (!question.trim() || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const reply = await api(rutas.asistente, { message: question });
      setTurns((list) => [...list, { question, reply }]);
    } catch (error) {
      setTurns((list) => [
        ...list,
        {
          question,
          reply: {
            answer: (error as Error).message,
            products: [],
            source: "error",
          },
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="chat" aria-label="Asistente de compras">
      <header>
        <div>
          <MessageCircle size={19} /> <strong>Asistente de compras</strong>
        </div>
        <button
          className="icon-button"
          type="button"
          aria-label="Cerrar chat"
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </header>
      <div className="chat-history" aria-live="polite">
        <p className="chat-answer">
          Hola, ¿qué pieza estás buscando? Cuéntame tu presupuesto o el material
          que prefieres.
        </p>
        {!turns.length && (
          <button
            type="button"
            className="chat-prompt"
            onClick={() => ask("Busco un regalo de lana bajo $20.000")}
          >
            Busco un regalo de lana bajo $20.000 <ArrowRight size={14} />
          </button>
        )}
        {turns.map(({ question, reply }, i) => (
          <div className="chat-turn" key={i}>
            <p className="chat-question">{question}</p>
            <p className="chat-answer">{reply.answer}</p>
            {reply.products.map((p) => (
              <Link key={p.id} href={"/producto/" + p.slug} onClick={onClose}>
                <span>{p.name}</span>
                <strong>{clp(p.price)}</strong>
              </Link>
            ))}
            {reply.source !== "error" && (
              <small>
                {reply.source === "ia"
                  ? "Respuesta asistida por IA"
                  : "Búsqueda en el catálogo"}
              </small>
            )}
          </div>
        ))}
        {busy && <p>Buscando en la vitrina…</p>}
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void ask(message);
        }}
      >
        <input
          ref={inputRef}
          aria-label="Mensaje para el asistente"
          placeholder="Escribe tu consulta"
          value={message}
          maxLength={350}
          onChange={(event) => setMessage(event.target.value)}
        />
        <button
          className="button primary icon-button"
          type="submit"
          disabled={busy || !message.trim()}
          aria-label="Enviar consulta"
        >
          <ArrowRight size={19} />
        </button>
      </form>
    </section>
  );
}
