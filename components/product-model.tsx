"use client";

import dynamic from "next/dynamic";
import { Box, ScanLine, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

const ProductModelStage = dynamic(
  () =>
    import("@/components/product-model-stage").then(
      (mod) => mod.ProductModelStage,
    ),
  {
    ssr: false,
    loading: () => (
      <div className="model-stage" data-state="loading">
        <p className="model-loading" role="status">
          Cargando pieza en 3D…
        </p>
      </div>
    ),
  },
);

// Precarga el chunk del visor 3D al aproximarse al botón sin cargar @google/model-viewer en la ruta inicial.
const preloadStage = () => {
  void import("@/components/product-model-stage");
};

export function ProductModel({
  model,
  name,
  image,
}: {
  model: string;
  name: string;
  image: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);
  const [open, setOpen] = useState(false);

  // Mueve el foco al botón de cierre al abrir y lo restaura en el disparador al cerrar tras el commit.
  useEffect(() => {
    if (open) {
      wasOpenRef.current = true;
      closeButtonRef.current?.focus();
      return;
    }
    if (!wasOpenRef.current) return;
    wasOpenRef.current = false;
    triggerRef.current?.focus();
  }, [open]);

  function closeDialog() {
    if (dialog.current?.open) dialog.current.close();
  }

  return (
    <>
      <button
        ref={triggerRef}
        className="button secondary"
        type="button"
        onMouseEnter={preloadStage}
        onFocus={preloadStage}
        onClick={() => {
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        <Box size={17} /> Ver en tu espacio
      </button>
      <dialog
        className="model-dialog"
        ref={dialog}
        onClose={() => setOpen(false)}
        onCancel={(event) => {
          event.preventDefault();
          closeDialog();
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            closeDialog();
          }
        }}
        aria-labelledby="model-title"
      >
        {open && (
          <>
            <header>
              <div>
                <p className="eyebrow">
                  <ScanLine size={16} /> Realidad aumentada
                </p>
                <h2 id="model-title">{name} en tu espacio</h2>
              </div>
              <button
                ref={closeButtonRef}
                className="icon-button"
                aria-label="Cerrar vista de realidad aumentada"
                type="button"
                onClick={closeDialog}
              >
                <X size={22} />
              </button>
            </header>
            <ProductModelStage model={model} name={name} image={image} />
          </>
        )}
      </dialog>
    </>
  );
}
