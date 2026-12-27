import type { ReactNode } from "react";
import Header from "./Header";
import Footer from "../sections/Footer";
import ScrollProgressBar from "./ScrollProgressBar";
import MobileCTABar from "./MobileCTABar";
import CookieConsent from "./CookieConsent";
import { usePage } from "../lib/page";

/** Cabecera, pie y barra fija de móvil comunes a todas las páginas públicas. */
export default function Layout({ children }: { children: ReactNode }) {
  const { key } = usePage();
  return (
    <div className="min-h-screen bg-navy">
      <ScrollProgressBar />
      <Header />
      <main>{children}</main>
      <Footer />
      {/* En "gracias" ya han pedido la propuesta: sin barra */}
      {key !== "thanks" && <MobileCTABar />}
      <CookieConsent />
    </div>
  );
}
