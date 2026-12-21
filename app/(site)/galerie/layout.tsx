import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Galerie — Bitumad en images",
  description:
    "Transport maritime, stockage, livraison et routes de Madagascar : découvrez en images la chaîne logistique du bitume Bitumad.",
  alternates: { canonical: "/galerie" },
  openGraph: {
    title: "Galerie Bitumad — Du port au chantier",
    description:
      "Transport maritime, stockage, livraison et routes de Madagascar : la chaîne logistique du bitume Bitumad en images.",
    url: "https://www.bitumad.mg/galerie",
  },
};

export default function GalerieLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
