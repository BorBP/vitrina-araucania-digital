import type { Metadata, Viewport } from "next";
import { StoreShell } from "@/components/shell";
import { serverSession } from "@/lib/server";
import "./globals.css";
import "./market.css";

export const dynamic = "force-dynamic";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#ffffff",
};

export const metadata: Metadata = {
  title: {
    default: "Vitrina Araucanía · Hecho a mano en el sur",
    template: "%s · Vitrina Araucanía",
  },
  description:
    "Explora artesanía de La Araucanía y recorre los locales del Mercado de Temuco.",
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const initialSession = await serverSession();
  return (
    <html lang="es-CL">
      <head>
        <link
          rel="preload"
          href="/fonts/dm-sans.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
      </head>
      <body>
        <StoreShell initialSession={initialSession}>{children}</StoreShell>
      </body>
    </html>
  );
}
