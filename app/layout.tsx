import type { Metadata } from "next";
import { StoreShell } from "@/components/shell";
import "./globals.css";
import "./market.css";

export const metadata: Metadata = {
  title: {
    default: "Vitrina Araucanía · Hecho a mano en el sur",
    template: "%s · Vitrina Araucanía",
  },
  description:
    "Explora artesanía de La Araucanía y recorre los locales del Mercado de Temuco.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es-CL">
      <body>
        <StoreShell>{children}</StoreShell>
      </body>
    </html>
  );
}
