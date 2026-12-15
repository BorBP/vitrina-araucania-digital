"use client";

import { Rotate3D, ScanLine } from "lucide-react";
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

/** Escenario 3D/RA cargado de forma diferida para mantener liviano el paquete inicial de la ficha. */
export function ProductModelStage({
  model,
  name,
  image,
}: {
  model: string;
  name: string;
  image: string;
}) {
  const viewer = useRef<ModelViewerElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [supportsAR, setSupportsAR] = useState(false);

  useEffect(() => {
    const element = viewer.current;
    if (!element) return;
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
  }, []);

  return (
    <>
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
  );
}
