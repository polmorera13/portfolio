import { useTranslation } from "../lib/i18n";
import { faqItems } from "../data/faq";
import { UGC_BCN_FAQ, UGC_BCN_MAIN, ugcBarcelonaExamples } from "../data/ugcBarcelona";
import { getPublicUrl } from "../lib/supabase";
import { getInitialData } from "../lib/initialData";
import { pageVideos } from "../seo/videos";
import { usePage } from "../lib/page";
import { pageHref } from "../routes";
import Breadcrumbs from "../components/Breadcrumbs";
import CtaBlock from "../components/CtaBlock";
import FaqList from "../components/FaqList";
import VideoPlayer from "../components/VideoPlayer";
import ServiceVideo from "../components/ServiceVideo";
import { ProcessSteps, RelatedCases, TextCards } from "../components/ServiceBlocks";
import type { Locale } from "../types";

const LINK = "text-brand-blue font-semibold hover:text-off-white transition-colors";

/** Creador UGC en Barcelona: /creador-ugc-barcelona/, /en/ugc-creator-barcelona/, /ca/creador-ugc-barcelona/. */
export default function UgcBarcelonaPage() {
  const { t } = useTranslation();
  const { lang } = usePage();
  const l = lang as Locale;
  const data = getInitialData();
  const examples = ugcBarcelonaExamples(data);
  // Nombres de los vídeos (los mismos que en sus VideoObject)
  const names = pageVideos("ugc-barcelona", l, data).map((v) => v.name);
  const faqs = [...UGC_BCN_FAQ, ...faqItems.filter((f) => f.question.es === "¿Cuánto cuesta?")];
  const ways = t("bcnpage.ways", { returnObjects: true }) as { t: string; d: string }[];
  const what = [
    { t: t("nav.svc_ads"), d: t("bcnpage.what.svc-ads"), href: pageHref("svc-ads", l) },
    { t: t("nav.svc_social"), d: t("bcnpage.what.svc-social"), href: pageHref("svc-social", l) },
    { t: t("nav.svc_corporate"), d: t("bcnpage.what.svc-corporate"), href: pageHref("svc-corporate", l) },
  ];

  return (
    <>
      <section className="max-w-content mx-auto section-padding pt-28 lg:pt-36 pb-10 lg:pb-16">
        <Breadcrumbs items={[{ label: t("bcnpage.crumb") }]} />
        <div className="grid grid-cols-1 lg:grid-cols-[1.1fr_1fr] gap-10 lg:gap-14 items-start mt-8">
          <div className="flex flex-col gap-6">
            <h1 className="text-off-white font-bold" style={{ fontSize: "clamp(32px, 4.6vw, 60px)", lineHeight: 1.05, letterSpacing: "-0.01em" }}>
              {t("bcnpage.h1")}
            </h1>
            <p className="text-steel-blue text-lg leading-relaxed">{t("bcnpage.intro")}</p>
            <div data-page-cta className="flex flex-col sm:flex-row gap-3 mt-2">
              <a href={pageHref("home", l, "contacto-propuesta")} className="bg-brand-blue-deep text-off-white font-semibold px-7 py-3.5 rounded-lg text-center hover:bg-brand-blue-deep/90 transition-colors">
                {t("minicta.primary")}
              </a>
              <a href={pageHref("home", l, "contacto")} className="text-brand-blue font-semibold px-2 py-3.5 text-center hover:text-off-white transition-colors">
                {t("svcpage.or_quote")}
              </a>
            </div>
          </div>
          <div className="flex justify-center">
            <ServiceVideo
              file={UGC_BCN_MAIN.file}
              poster={UGC_BCN_MAIN.poster}
              aspect="9 / 16"
              style={{ width: "min(100%, calc(80vh * 9 / 16))" }}
              indexable
              ariaName={names[0]}
            />
          </div>
        </div>
      </section>

      <TextCards title={t("bcnpage.ways_title")} items={ways} cols={3} />
      <TextCards title={t("bcnpage.what_title")} items={what} cols={3} />

      {/* Ejemplos (vídeos del portfolio, distintos de los de "Creador UGC hombre") */}
      {examples.length > 1 && (
        <section className="max-w-content mx-auto section-padding py-10 lg:py-14">
          <h2 className="text-off-white font-bold text-2xl lg:text-3xl mb-6">{t("svcpage.examples")}</h2>
          <div className="grid gap-4 grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
            {examples.map((v, i) => (
              <VideoPlayer
                key={v.file}
                src={getPublicUrl(v.file)}
                poster={v.poster ? getPublicUrl(v.poster) : null}
                aspectRatio="9:16"
                title={v.brand}
                client={null}
                indexable
                ariaName={names[i + 1]}
              />
            ))}
          </div>
        </section>
      )}

      <section className="max-w-content mx-auto section-padding py-10 lg:py-14 grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-14">
        <div className="flex flex-col gap-4">
          <h2 className="text-off-white font-bold text-2xl lg:text-3xl">{t("bcnpage.lang_title")}</h2>
          <p className="text-steel-blue" style={{ fontSize: "18px", lineHeight: 1.6 }}>{t("bcnpage.lang_text")}</p>
        </div>
        <div className="flex flex-col gap-4">
          <h2 className="text-off-white font-bold text-2xl lg:text-3xl">{t("bcnpage.who_title")}</h2>
          <p className="text-steel-blue" style={{ fontSize: "18px", lineHeight: 1.6 }}>{t("bcnpage.who_text")}</p>
          <p className="flex flex-wrap gap-x-8 gap-y-2">
            <a href={pageHref("ugc-male", l)} className={LINK}>{t("links.ugc_male_page")}</a>
            <a href={pageHref("about", l)} className={LINK}>{t("links.more_about")}</a>
          </p>
        </div>
      </section>

      <ProcessSteps />
      <RelatedCases slugs={["dogfy", "agencia"]} />

      {/* Preguntas */}
      <section className="max-w-content mx-auto section-padding py-10 lg:py-14">
        <h2 className="text-off-white font-bold text-2xl lg:text-3xl mb-6">{t("svcpage.faq")}</h2>
        <FaqList items={faqs} />
      </section>

      <CtaBlock />
    </>
  );
}
