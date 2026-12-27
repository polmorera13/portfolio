// Google Analytics 4 con consentimiento previo.
//
// Para activarlo: pega aquí el ID de medición (G-XXXXXXXXXX) y publica. Mientras
// esté vacío no se carga nada, no sale el aviso de cookies y la política de
// privacidad sigue diciendo que no hay cookies de análisis. Con el ID puesto,
// el aviso y el texto legal cambian solos.
export const GA_ID: string = import.meta.env.VITE_GA_ID || "";

export type Consent = "granted" | "denied";
const KEY = "pm-cookies";
/** Lo lanza el enlace «Cookies» del pie para volver a abrir el aviso. */
export const OPEN_EVENT = "pm:cookies";

type Gtag = (...args: unknown[]) => void;
type W = Window & { dataLayer?: unknown[]; gtag?: Gtag };

export function getConsent(): Consent | null {
  try {
    const v = localStorage.getItem(KEY);
    return v === "granted" || v === "denied" ? v : null;
  } catch {
    return null;
  }
}

/** Descarga Google Analytics. Solo se llama después de que la persona acepte. */
export function loadAnalytics() {
  const w = window as W;
  if (!GA_ID || w.gtag) return;
  w.dataLayer = w.dataLayer || [];
  // gtag.js necesita el objeto "arguments", no un array
  w.gtag = function gtag() {
    // eslint-disable-next-line prefer-rest-params
    w.dataLayer!.push(arguments);
  };
  w.gtag("js", new Date());
  w.gtag("config", GA_ID, { allow_google_signals: false, allow_ad_personalization_signals: false });
  const s = document.createElement("script");
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`;
  document.head.appendChild(s);
}

export function track(event: string, params: Record<string, string> = {}) {
  (window as W).gtag?.("event", event, params);
}

export function setConsent(value: Consent) {
  try {
    localStorage.setItem(KEY, value);
  } catch {
    // sin almacenamiento: vale solo para esta página
  }
  if (value === "granted") {
    loadAnalytics();
    return;
  }
  // Rechazar después de haber aceptado: se borran las cookies y se recarga sin Analytics
  const had = !!(window as W).gtag;
  const host = location.hostname;
  for (const c of document.cookie.split(";")) {
    const name = c.split("=")[0].trim();
    if (!name.startsWith("_ga")) continue;
    for (const d of ["", `; domain=${host}`, `; domain=.${host}`]) {
      document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${d}`;
    }
  }
  if (had) location.reload();
}
