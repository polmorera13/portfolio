import { useEffect, useState } from "react";
import { useTranslation } from "../lib/i18n";
import { whatsappUrl, WhatsAppIcon } from "../lib/whatsapp";
import { usePage } from "../lib/page";
import { pageHref } from "../routes";

const BAR_HEIGHT = 52; // alto de los botones
const BAR_GAP = 12; // separación del borde inferior

// Barra fija inferior, solo por debajo de 768 px (md:hidden).
// Se ve siempre que no haya en pantalla otro botón de la página: los de la portada
// (#hero-ctas), el contacto o cualquier bloque marcado con data-page-cta. Con el menú abierto la oculta el
// CSS (html[data-menu-open], lo pone el Header).
export default function MobileCTABar({
  href,
  label,
  heroId = "hero-ctas",
  contactId = "contacto",
}: {
  /** Adónde lleva el botón principal y su texto (por defecto, la propuesta gratis del contacto). */
  href?: string;
  label?: string;
  /** Mientras se ve alguno de estos dos elementos, la barra se oculta. */
  heroId?: string;
  contactId?: string;
} = {}) {
  const { t } = useTranslation();
  const { key, lang } = usePage();
  // El formulario solo está en la portada: desde las demás páginas hay que ir hasta allí
  const target = href ?? (key === "home" ? "#contacto-propuesta" : pageHref("home", lang, "contacto-propuesta"));
  // Oculta hasta saber qué botones se ven
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const own = [
      document.getElementById(heroId),
      document.getElementById(contactId),
      ...document.querySelectorAll("[data-page-cta]"),
    ].filter((el): el is Element => el !== null);
    if (!own.length) {
      setVisible(true);
      return;
    }
    const onScreen = new Set<Element>();
    const o = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) onScreen.add(e.target);
        else onScreen.delete(e.target);
      }
      setVisible(onScreen.size === 0);
    });
    own.forEach((el) => o.observe(el));
    return () => o.disconnect();
  }, [heroId, contactId]);

  return (
    <>
      {/* Espacio al final de la página para que la barra no tape el pie */}
      <div
        aria-hidden="true"
        className="md:hidden"
        style={{ height: visible ? `calc(${BAR_HEIGHT + BAR_GAP * 2}px + env(safe-area-inset-bottom))` : 0 }}
      />

      <div
        className="mobile-cta-bar md:hidden fixed z-40 flex gap-3"
        style={{
          left: 16,
          right: 16,
          bottom: `calc(${BAR_GAP}px + env(safe-area-inset-bottom))`,
          opacity: visible ? 1 : 0,
          transform: visible ? "translateY(0)" : "translateY(8px)",
          pointerEvents: visible ? "auto" : "none",
          transition: "opacity 200ms ease-out, transform 200ms ease-out",
        }}
        aria-hidden={!visible}
      >
        <a
          href={target}
          tabIndex={visible ? 0 : -1}
          className="flex-[2] flex items-center justify-center bg-brand-blue-deep text-off-white font-semibold text-base rounded-lg shadow-lg shadow-black/30"
          style={{ height: BAR_HEIGHT }}
        >
          {label ?? t("nav.cta")}
        </a>
        <a
          href={whatsappUrl(t("contact.whatsapp_msg"))}
          target="_blank"
          rel="noopener"
          tabIndex={visible ? 0 : -1}
          aria-label="WhatsApp"
          className="flex items-center justify-center bg-navy border border-brand-blue/40 text-brand-blue rounded-lg shadow-lg shadow-black/30"
          style={{ width: BAR_HEIGHT, height: BAR_HEIGHT }}
        >
          <WhatsAppIcon size={22} />
        </a>
      </div>
    </>
  );
}
