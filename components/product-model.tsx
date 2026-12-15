"use client";

import { Box, Rotate3D, ScanLine, X } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type DetailedHTMLProps,
  type HTMLAttributes,
} from "react";
import type { ModelViewerElement } from "@google/model-viewer";

declare module "react" {
  // React 19 exige declarar elementos web personalizados dentro del namespace JSX.
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      "model-viewer": DetailedHTMLProps<
        HTMLAttributes<ModelViewerElement>,
        ModelViewerElement
      > & {
        src: string;
        alt: string;
        ar: boolean;
        "ar-modes": string;
        "camera-controls": boolean;
        "camera-orbit": string;
        "shadow-intensity": string;
        "touch-action": string;
        "interaction-prompt": string;
      };
    }
  }
}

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
  const viewer = useRef<ModelViewerElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [supportsAR, setSupportsAR] = useState(false);

  // Mueve el foco al botón de cierre al abrir y lo restaura al cerrar tras el commit.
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

  useEffect(() => {
    const element = viewer.current;
    if (!open || !element) return;
    let active = true;
    function loaded() {
      setStatus("ready");
      setSupportsAR(element?.canActivateAR ?? false);
    }
    function failed() {
      setStatus("error");
    }
    function arStatus() {
      setSupportsAR(element?.canActivateAR ?? false);
    }
    element.addEventListener("load", loaded);
    element.addEventListener("error", failed);
    element.addEventListener("ar-status", arStatus);
    void import("@google/model-viewer")
      .then(() => {
        if (active && element.loaded) loaded();
      })
      .catch(() => {
        if (active) failed();
      });
    return () => {
      active = false;
      element.removeEventListener("load", loaded);
      element.removeEventListener("error", failed);
      element.removeEventListener("ar-status", arStatus);
    };
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        className="button secondary"
        type="button"
        onClick={() => {
          setStatus("loading");
          setSupportsAR(false);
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
            <div className="model-stage" data-state={status}>
              {status === "error" ? (
                <img src={image} width={800} height={800} alt={name} />
              ) : (
                <model-viewer
                  ref={viewer}
                  src={model}
                  alt={"Modelo tridimensional de " + name}
                  ar
                  ar-modes="webxr scene-viewer quick-look"
                  camera-controls
                  camera-orbit="32deg 72deg 105%"
                  shadow-intensity="1.1"
                  touch-action="pan-y"
                  interaction-prompt="none"
                >
                  <button
                    slot="ar-button"
                    className="button primary model-ar-button"
                    type="button"
                  >
                    <ScanLine size={18} /> Colocar con mi cámara
                  </button>
                </model-viewer>
              )}
              {status === "loading" && (
                <p className="model-loading" role="status">
                  Cargando pieza en 3D…
                </p>
              )}
            </div>
            <p className="model-note">
              <Rotate3D size={18} />
              {status === "error"
                ? "La vista 3D no está disponible. Puedes seguir revisando la foto de la pieza."
                : supportsAR
                  ? "Gira la pieza o apunta tu cámara a una superficie plana."
                  : "Gira y acerca la pieza en 3D. Para colocarla con la cámara, abre esta ficha en un celular compatible con RA."}
            </p>
          </>
        )}
      </dialog>
    </>
  );
}
