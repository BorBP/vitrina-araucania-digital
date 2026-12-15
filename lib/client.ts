"use client";

import { useEffect, useState } from "react";
import { rutas, type Ruta } from "./contrato";
import type { EventKind } from "./types";

function sessionId() {
  const stored = sessionStorage.getItem("va-session");
  if (stored) return stored;
  const id = crypto.randomUUID();
  sessionStorage.setItem("va-session", id);
  return id;
}

/** Llama a la API. El tipo de la respuesta y del cuerpo sale de `rutas`. */
export async function api<Res>(path: Ruta<Res>): Promise<Res>;
export async function api<Res, Body>(
  path: Ruta<Res, Body>,
  input: Body,
): Promise<Res>;
export async function api(
  path: string,
  input?: object | FormData,
): Promise<unknown> {
  const headers: Record<string, string> = { "x-vitrina-session": sessionId() };
  if (input && !(input instanceof FormData))
    headers["Content-Type"] = "application/json";
  const response = await fetch("/api/" + path, {
    headers,
    method: input ? "POST" : "GET",
    body:
      input instanceof FormData
        ? input
        : input
          ? JSON.stringify(input)
          : undefined,
    cache: "no-store",
  });
  const data = await response.json();
  if (!response.ok)
    throw Error(data.error ?? "No pudimos completar la solicitud.");
  return data;
}

export function emit(kind: EventKind, product_id?: string) {
  void api(rutas.eventos, { kind, product_id }).catch(() => {});
}

export function useResource<T>(
  path: Ruta<T> | null,
  initialPath?: string,
  initialData?: T,
) {
  const [state, setState] = useState<{
    path: string;
    value?: T;
    error?: string;
  } | null>(() =>
    initialPath !== undefined && initialData !== undefined
      ? { path: initialPath, value: initialData }
      : null,
  );
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!path) return;
    if (version === 0 && initialData !== undefined && initialPath === path) {
      return;
    }
    let live = true;
    api(path).then(
      (value) => {
        if (live) setState({ path, value });
      },
      (e) => {
        if (live) setState({ path, error: e.message });
      },
    );
    return () => {
      live = false;
    };
  }, [path, version, initialPath, initialData]);
  const current =
    state?.path === path
      ? state
      : initialData !== undefined && initialPath === path
        ? { path: initialPath, value: initialData, error: undefined }
        : null;
  return {
    data: current?.value,
    error: current?.error,
    refresh: () => setVersion((value) => value + 1),
  };
}
