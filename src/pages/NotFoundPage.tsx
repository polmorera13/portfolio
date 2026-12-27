import { useTranslation } from "../lib/i18n";
import { usePage } from "../lib/page";
import { pageHref, type PageKey } from "../routes";

/** 404: el servidor devuelve este HTML con estado 404 (Caddyfile → /404.html). */
export default function NotFoundPage() {
  const { t } = useTranslation();
  const { lang } = usePage();
  const links: [PageKey, string][] = [
    ["svc-ads", t("nav.svc_ads")],
    ["svc-social", t("nav.svc_social")],
    ["cases", t("nav.cases")],
    ["about", t("nav.about")],
  ];
  return (
    <section className="max-w-6xl mx-auto section-padding pt-28 lg:pt-40 pb-24 lg:pb-32">
      <div className="grid lg:grid-cols-[minmax(0,340px)_1fr] gap-12 lg:gap-20 items-center">
        {/* Fotograma vertical: la "toma" que no ha salido */}
        <figure className="relative mx-auto w-full max-w-[280px] lg:max-w-none aspect-[9/16] rounded-[28px] overflow-hidden border border-brand-blue/25 shadow-[0_30px_80px_-20px_rgba(74,144,217,0.35)] bg-navy">
          <img
            src="/pol-morera-640.webp"
            srcSet="/pol-morera-160.webp 160w, /pol-morera-640.webp 640w"
            sizes="(min-width: 1024px) 340px, 280px"
            alt="Pol Morera"
            width={640}
            height={801}
            className="absolute inset-0 w-full h-full object-cover object-[50%_30%] grayscale-[35%]"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-navy/40 via-transparent to-navy/80" />
          {/* Interfaz de cámara */}
          <div className="absolute top-4 left-4 right-4 flex items-center justify-between text-[11px] font-semibold tracking-[0.12em] text-off-white/90">
            <span className="flex items-center gap-1.5">
              <span className="nf-rec w-2 h-2 rounded-full bg-[#E5484D]" />
              REC
            </span>
            <span className="tabular-nums">00:04:04</span>
          </div>
          <div className="absolute inset-6 pointer-events-none">
            <span className="absolute top-6 left-0 w-5 h-5 border-t-2 border-l-2 border-off-white/50" />
            <span className="absolute top-6 right-0 w-5 h-5 border-t-2 border-r-2 border-off-white/50" />
            <span className="absolute bottom-16 left-0 w-5 h-5 border-b-2 border-l-2 border-off-white/50" />
            <span className="absolute bottom-16 right-0 w-5 h-5 border-b-2 border-r-2 border-off-white/50" />
          </div>
          {/* Subtítulo bajo la barbilla, como en los vídeos */}
          <figcaption
            className="absolute left-0 right-0 bottom-[22%] text-center font-bold text-off-white uppercase"
            style={{ fontSize: "clamp(20px, 2.4vw, 26px)", textShadow: "0 2px 0 #0D1B2A, 0 0 14px rgba(13,27,42,0.9)" }}
          >
            {t("notfound.caption")}
          </figcaption>
          <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between text-[11px] font-semibold tracking-[0.12em] text-off-white/80">
            <span>{t("notfound.take")}</span>
            <span className="px-2 py-0.5 rounded bg-[#E5484D]/90 text-off-white">404</span>
          </div>
        </figure>

        <div className="flex flex-col gap-6 text-center lg:text-left items-center lg:items-start">
          <span className="text-brand-blue font-semibold text-sm tracking-[0.18em] uppercase">{t("notfound.eyebrow")}</span>
          <h1 className="text-off-white font-bold" style={{ fontSize: "clamp(32px, 5vw, 60px)", lineHeight: 1.05 }}>
            {t("notfound.h1")}
          </h1>
          <p className="text-steel-blue text-lg max-w-xl">{t("notfound.text")}</p>

          <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
            <a href={pageHref("home", lang)} className="bg-brand-blue-deep text-off-white font-semibold px-7 py-3.5 rounded-lg text-center hover:bg-brand-blue-deep/90 transition-colors">
              {t("notfound.home")}
            </a>
            <a href={pageHref("home", lang, "contacto")} className="border border-brand-blue/40 text-brand-blue font-semibold px-7 py-3.5 rounded-lg text-center hover:border-brand-blue hover:text-off-white transition-colors">
              {t("notfound.contact")}
            </a>
          </div>

          <div className="w-full max-w-xl pt-6 mt-2 border-t border-brand-blue/15">
            <p className="text-steel-blue/80 text-sm mb-3">{t("notfound.alt")}</p>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {links.map(([key, label]) => (
                <li key={key}>
                  <a
                    href={pageHref(key, lang)}
                    className="group flex items-center justify-between gap-3 rounded-lg border border-brand-blue/15 bg-white/[0.02] px-4 py-3 text-off-white font-medium hover:border-brand-blue/50 hover:bg-brand-blue/[0.06] transition-colors"
                  >
                    {label}
                    <span aria-hidden className="text-brand-blue transition-transform group-hover:translate-x-1">→</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
      <style>{`.nf-rec{animation:nfRec 1.2s steps(1) infinite}@keyframes nfRec{50%{opacity:0}}@media (prefers-reduced-motion:reduce){.nf-rec{animation:none}}`}</style>
    </section>
  );
}
