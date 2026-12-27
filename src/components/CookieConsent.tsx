import { useEffect, useState } from "react";
import { useTranslation } from "../lib/i18n";
import { usePage } from "../lib/page";
import { pageHref } from "../routes";
import { GA_ID, OPEN_EVENT, getConsent, loadAnalytics, setConsent, track, type Consent } from "../lib/analytics";

/**
 * Aviso de cookies y carga de Google Analytics. Sin GA_ID no pinta ni carga nada.
 * Aceptar y Rechazar tienen el mismo peso (lo exige la AEPD).
 */
export default function CookieConsent() {
  const { t } = useTranslation();
  const { key, lang } = usePage();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!GA_ID) return;
    const c = getConsent();
    if (c === "granted") {
      loadAnalytics();
      // La página de gracias solo se ve tras enviar un formulario
      if (key === "thanks") track("generate_lead", { form: location.search.includes("propuesta") ? "propuesta" : "presupuesto" });
    } else if (!c) setOpen(true);

    const reopen = () => setOpen(true);
    const onClick = (e: MouseEvent) => {
      if ((e.target as Element | null)?.closest?.('a[href*="wa.me"]')) track("whatsapp_click");
    };
    window.addEventListener(OPEN_EVENT, reopen);
    document.addEventListener("click", onClick);
    return () => {
      window.removeEventListener(OPEN_EVENT, reopen);
      document.removeEventListener("click", onClick);
    };
  }, [key]);

  // La barra fija de móvil se aparta mientras el aviso está abierto (index.css)
  useEffect(() => {
    document.documentElement.toggleAttribute("data-cookies-open", open);
  }, [open]);

  if (!open) return null;
  const choose = (v: Consent) => {
    setConsent(v);
    setOpen(false);
  };
  const btn =
    "flex-1 sm:flex-none px-6 py-3 rounded-lg border border-brand-blue/50 text-off-white font-semibold text-sm hover:border-brand-blue hover:bg-brand-blue/10 transition-colors";

  return (
    <section
      role="dialog"
      aria-label={t("cookies.title")}
      className="fixed z-50 left-4 right-4 sm:left-6 sm:right-auto sm:max-w-md rounded-xl border border-brand-blue/25 bg-navy p-5 shadow-2xl shadow-black/50 flex flex-col gap-4"
      style={{ bottom: "calc(16px + env(safe-area-inset-bottom))" }}
    >
      <p className="text-steel-blue text-sm leading-relaxed">
        {t("cookies.text")}{" "}
        <a href={pageHref("privacy", lang)} className="text-brand-blue underline underline-offset-2 hover:text-off-white">
          {t("footer.privacy")}
        </a>
      </p>
      <div className="flex gap-3">
        <button type="button" className={btn} onClick={() => choose("denied")}>{t("cookies.reject")}</button>
        <button type="button" className={btn} onClick={() => choose("granted")}>{t("cookies.accept")}</button>
      </div>
    </section>
  );
}
