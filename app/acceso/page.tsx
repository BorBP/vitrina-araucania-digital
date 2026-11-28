"use client";

import { Suspense, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  FlaskConical,
  ShieldCheck,
  Store,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { api } from "@/lib/client";
import type { Role } from "@/lib/types";
import { ErrorState, Loading, useStore } from "@/components/shell";

const accounts = [
  { label: "Cliente", email: "cliente@vitrina.example", icon: UserRound },
  { label: "Vendedor", email: "vendedor@vitrina.example", icon: Store },
  { label: "Administrador", email: "admin@vitrina.example", icon: ShieldCheck },
];
export default function LoginPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Login />
    </Suspense>
  );
}
function Login() {
  const { demo, user, refreshUser } = useStore();
  const router = useRouter();
  const query = useSearchParams();
  const next = query.get("next");
  const [signup, setSignup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState(false);
  async function authenticate(
    input: { email: string; password: string; name?: string },
    create = false,
  ) {
    if (busy) return;
    const startOnboarding = create || confirmation;
    setBusy(true);
    setError("");
    setConfirmation(false);
    try {
      const result = await api<{ role: Role; confirmation?: boolean }>(
        "auth/" + (create ? "signup" : "login"),
        input,
      );
      if (result.confirmation) {
        setConfirmation(true);
        return;
      }
      await refreshUser();
      if (result.role === "cliente" && startOnboarding) {
        router.replace(
          "/preferencias?registro=1" +
            (next === "/checkout" ? "&next=checkout" : ""),
        );
        return;
      }
      router.replace(
        result.role === "vendedor"
          ? "/vendedor"
          : result.role === "admin"
            ? "/admin"
            : next === "/checkout"
              ? next
              : "/pedidos",
      );
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void authenticate(
      {
        name: String(data.get("name") ?? ""),
        email: String(data.get("email")),
        password: String(data.get("password")),
      },
      signup,
    );
  }
  return (
    <div className="wrap interior account-wrap">
      <div className="page-heading">
        <p className="eyebrow">
          <UserRound size={16} /> TU CUENTA
        </p>
        <h1>{signup ? "Crea tu cuenta" : "Inicia sesión"}</h1>
        <p>
          {signup
            ? "Guarda tus intereses y sigue tus pedidos."
            : user
              ? "Puedes ingresar con otra cuenta."
              : "Accede a tus pedidos o al panel de tu taller."}
        </p>
      </div>
      <form className="surface account-form" onSubmit={submit}>
        {signup && (
          <label>
            Tu nombre
            <input
              name="name"
              minLength={2}
              maxLength={100}
              autoComplete="name"
              required
            />
          </label>
        )}
        <label>
          Correo electrónico
          <input name="email" type="email" autoComplete="email" required />
        </label>
        <label>
          Contraseña
          <input
            name="password"
            type="password"
            minLength={8}
            maxLength={128}
            autoComplete={signup ? "new-password" : "current-password"}
            required
          />
        </label>
        {error && <ErrorState text={error} />}
        {confirmation && (
          <p role="status" className="alert">
            Revisa tu correo para confirmar la cuenta. Luego podrás iniciar
            sesión.
          </p>
        )}
        <button className="button primary" disabled={busy} type="submit">
          {signup ? "Crear cuenta" : "Entrar"} <ArrowRight size={18} />
        </button>
        <button
          className="text-button centered"
          type="button"
          onClick={() => {
            setSignup(!signup);
            setError("");
          }}
        >
          {signup ? "Ya tengo cuenta" : "Crear una cuenta"}
        </button>
      </form>
      {demo && (
        <section className="demo-accounts">
          <p className="eyebrow">
            <FlaskConical size={17} /> CUENTAS DEMO
          </p>
          <div>
            {accounts.map(({ label, email, icon: Icon }) => (
              <button
                className="button secondary"
                key={email}
                disabled={busy}
                onClick={() =>
                  authenticate({ email, password: "AraucaniaDemo26!" })
                }
              >
                <Icon size={17} /> {label}
              </button>
            ))}
          </div>
          <Link className="arrow-link" href="/privacidad">
            Privacidad <ArrowRight size={15} />
          </Link>
        </section>
      )}
    </div>
  );
}
