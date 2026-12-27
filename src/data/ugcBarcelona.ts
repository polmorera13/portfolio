import type { FAQItem } from "../types";
import type { InitialData } from "../lib/initialData";
import type { UgcMaleExample } from "./ugcMale";

// ─────────────────────────────────────────────────────────────────────────────
// Página "Creador UGC en Barcelona": vídeos (distintos de los de "Creador UGC
// hombre") y preguntas propias.
// ─────────────────────────────────────────────────────────────────────────────

/** Vídeo principal: Pol preguntando en la calle, para Ecoembes. */
export const UGC_BCN_MAIN = {
  file: "ecoembes-12-05-26-web.mp4",
  poster: "thumbs/ecoembes-12-05-26.jpg",
  brand: "Ecoembes",
};

export const UGC_BCN_EXAMPLES = [
  "minibatt-2-web.mp4",
  "axa-1-web.mp4",
  "sepiia-30-08-26-v3-compressed-web.mp4",
  "rioja-x-pol-morera-vid2-31-08-26-compressed-web.mp4",
  "reactiva-hogar-04-web.mp4",
  "ecoembes291225-web.mp4",
];

/** Ejemplos que están en el catálogo (con su marca y miniatura), en el orden de arriba. */
export function ugcBarcelonaExamples(data: InitialData | null): UgcMaleExample[] {
  const videos = data?.videos ?? [];
  return UGC_BCN_EXAMPLES.flatMap((file) => {
    const v = videos.find((x) => x.storage_path === file);
    return v && v.title ? [{ file, poster: v.thumbnail_path || null, brand: v.title }] : [];
  });
}

/** Preguntas de la página (la del precio sale de las generales, por su texto en español). */
export const UGC_BCN_FAQ: FAQItem[] = [
  {
    question: {
      es: "¿Grabas solo en Barcelona?",
      en: "Do you only film in Barcelona?",
      ca: "Graves només a Barcelona?",
    },
    answer: {
      es: "No. Trabajo desde Barcelona, pero grabo para negocios de toda España. Voy donde haga falta y el desplazamiento va incluido en el presupuesto. Si vendes un producto, me lo envías y lo grabo aquí.",
      en: "No. I'm based in Barcelona, but I film for businesses all over Spain. I go wherever it's needed, and travel is included in the quote. If you sell a product, you send it to me and I film it here.",
      ca: "No. Treballo des de Barcelona, però gravo per a negocis de tot Espanya. Vaig on calgui i el desplaçament va inclòs al pressupost. Si vens un producte, me l'envies i el gravo aquí.",
    },
  },
  {
    question: {
      es: "¿Puedes grabar en catalán?",
      en: "Can you film in Catalan or English?",
      ca: "Pots gravar en català?",
    },
    answer: {
      es: "Sí. Hablo castellano, catalán e inglés, así que puedo grabar el vídeo en el idioma de tus clientes.",
      en: "Yes. I speak Spanish, Catalan and English, so I can film the video in your customers' language.",
      ca: "Sí. Parlo català, castellà i anglès, així que puc gravar el vídeo en l'idioma dels teus clients.",
    },
  },
  {
    question: {
      es: "¿Qué diferencia hay entre un creador UGC y una agencia?",
      en: "What's the difference between a UGC creator and an agency?",
      ca: "Quina diferència hi ha entre un creador UGC i una agència?",
    },
    answer: {
      es: "Conmigo hablas directamente con la persona que escribe el guion y graba tus vídeos, y mi equipo se encarga de la edición. Si tu campaña necesita otros perfiles, cuento con una red de actores y actrices. Y si eres una agencia, también trabajo para tus clientes.",
      en: "With me, you talk directly to the person who writes the script and films your videos, and my team takes care of the editing. If your campaign needs other profiles, I have a network of actors and actresses. And if you're an agency, I also work for your clients.",
      ca: "Amb mi parles directament amb la persona que escriu el guió i grava els teus vídeos, i el meu equip s'encarrega de l'edició. Si la teva campanya necessita altres perfils, tinc una xarxa d'actors i actrius. I si ets una agència, també treballo per als teus clients.",
    },
  },
];
