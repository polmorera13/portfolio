// Contenido: todo sale de lo ya publicado en polmorera.es (textos, cifras, casos, logos y vídeos).
const M = "https://media.polmorera.es";
const CTA = "/#contacto-propuesta";
const PASOS = [
  ["", "Un vídeo que vende, por dentro", "Baja y te lo desmonto, capa a capa."],
  ["El gancho", "Los primeros segundos tienen que enganchar", "El guion lo escribo yo, con el mensaje claro desde el principio. Tú lo revisas antes de grabar."],
  ["La persona", "Alguien real hablando de lo que vendes", "Normalmente salgo yo. Si tu campaña necesita otro perfil, trabajo con mi red de actores y actrices."],
  ["El lugar", "Tu negocio, o tu producto en mis manos", "Si tienes un local, una tienda o una oficina, voy a grabar allí. Si vendes un producto, me lo envías."],
  ["La edición", "Tu logo, tus colores y textos en pantalla", "La hace mi equipo. Los cambios están incluidos."],
  ["El objetivo", "Atraer, convencer o convertir", "Cada pieza tiene un objetivo claro. Lo demás es ruido."],
  ["3 × 3", "Y de uno salen nueve", "3 anuncios con 3 ganchos cada uno: 9 versiones para probar cuál funciona mejor."],
];
const TRAB = [
  ["Sepiia", "Redes", "sepiia-30-08-26-v3-compressed"], ["Dogfy Diet", "Anuncio", "dogfy-diet-26-08-26-2"], ["Bezoya", "Redes", "bezoya-11-05-26-compressed"],
  ["Rastreator", "Anuncio", "rastreator-5-09-26-compressed"], ["AXA", "Redes", "axa-1"], ["Rioja", "Redes", "rioja-x-pol-morera-vid2-31-08-26-compressed"],
  ["Verisure", "Anuncio", "verisure-0726-crea9-compressed"], ["Petroprix", "Anuncio", "petroprix2-240725-1-1-1"], ["Yoigo", "Anuncio", "yoigo-3-vert-09-26-1"], ["Reactiva Online", "Anuncio", "hogar-05-casoreal-f1-inviertepanel-9x16-compressed"], ["MiniBatt", "Anuncio", "minibatt-2"],
];
const LOGOS = [["Revolut", "revolut", 360, 84], ["Pepsi", "pepsi", 116, 116], ["Braun", "braun", 274, 116], ["Verisure", "verisure", 269, 116], ["Google Gemini", "gemini", 360, 81], ["Gillette", "gillette", 360, 91], ["Iberdrola", "iberdrola", 100, 116], ["Yoigo", "yoigo", 360, 114], ["Just Eat", "justeat", 117, 116], ["Daikin", "daikin", 360, 77], ["Wallapop", "wallapop", 360, 94], ["Qonto", "qonto", 360, 109], ["Too Good To Go", "toogoodtogo", 149, 116], ["Bezoya", "bezoya", 193, 116], ["Yadea", "yadea", 360, 97]];
const TOMAS = [["Día 1", "Llamada", "Me cuentas tu negocio en una llamada corta.", "contarme qué vendes"], ["Día 2", "Guion", "Te paso el guion y lo apruebas antes de grabar.", "dar el OK"], ["Días 3–5", "Producción", "Grabo en tu negocio o con tu producto, y mi equipo lo edita.", "nada"], ["Días 5–7", "Entrega", "Recibes los vídeos listos para publicar. Cambios incluidos.", "publicarlos"]];
const FAQ = [
  ["¿Qué tengo que darte yo?", "Casi nada. Una llamada corta para contarme tu negocio, a quién le vendes y qué quieres conseguir. Si es un producto, me lo envías. El guion lo escribo yo y lo revisas antes de grabar."],
  ["¿Vienes a grabar a mi negocio o te envío el producto?", "Las dos cosas. Si tienes un local, una tienda, una clínica o una oficina, voy a grabar allí, y el desplazamiento va incluido en el presupuesto. Si vendes un producto, me lo envías y lo grabo yo."],
  ["¿Sales tú en cámara o trabajas con actores?", "Normalmente salgo yo: soy creador UGC hombre. Si tu campaña necesita otro perfil (otra edad, o una mujer), trabajo con una red de actores y actrices de distintas edades. Lo decidimos según el tono de la campaña y a quién le vendes."],
  ["¿Y si no me gusta el resultado?", "Revisas el guion antes de grabar, así que sabes lo que vas a recibir. Y después hago los cambios que necesites hasta que el vídeo es exactamente como lo quieres."],
];
const logo = ([n, f, w, h], oculto) => { const a = Math.round(Math.min(46, Math.sqrt(4300 / (w / h)))); return `<img src="/logos/${f}.webp" alt="${oculto ? "" : n}" width="${Math.round((a * w) / h)}" height="${a}" loading="lazy" decoding="async">`; };
const boton = (t = "Pide tu propuesta gratis", c = "") => `<a class="boton ${c}" href="${CTA}">${t}</a>`;

export const pagina = ({ css, main }) => `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Vídeos que venden, por dentro (prueba 3D) | Pol Morera</title>
<meta name="description" content="Página de prueba en 3D de Pol Morera, creador UGC hombre en España: qué lleva por dentro un vídeo que vende.">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#0d1b2a">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preload" as="font" type="font/woff2" crossorigin href="/test/fonts/poppins-700.woff2">
<link rel="preload" as="font" type="font/woff2" crossorigin href="/test/fonts/poppins-400.woff2">
<link rel="preload" as="image" type="image/webp" fetchpriority="high" href="/test/img/fija-portada-2-800.webp" imagesrcset="/test/img/fija-portada-2-800.webp 800w, /test/img/fija-portada-2-1300.webp 1300w" imagesizes="(max-width: 860px) 130vw, 70vw">
<script>(function(d){var c=navigator.connection;if(!matchMedia("(prefers-reduced-motion: reduce)").matches&&!(c&&c.saveData))d.classList.add("pin")})(document.documentElement)</script>
<style>${css}</style>
</head>
<body>
<a class="salto" href="#trabajos">Saltar al contenido</a>
<header class="cab"><a class="marca" href="#portada">Pol Morera</a><nav aria-label="Secciones"><a href="#trabajos">Trabajos</a><a href="#casos">Casos</a><a href="#proceso">Cómo trabajo</a></nav>${boton("Propuesta gratis", "mini")}</header>
<canvas id="lienzo" aria-hidden="true"></canvas>

<main>
<section id="portada" class="portada">
  <div class="fijo">
    <div class="texto">
      <h1><span class="antes">Pol Morera · Creador UGC hombre en España</span> Vídeos que venden.</h1>
      <p class="entra">Vídeos que convierten en ventas, que dan a conocer tu marca y que dan vida a tu web.</p>
      <div class="ctas" id="ctas-portada">${boton()}<a class="enlace" href="#trabajos">Ver trabajos</a></div>
      <p class="nota">Respondemos en menos de 24 horas.</p>
    </div>
    <div class="haz" aria-hidden="true"></div><div class="caja" id="caja-portada"><img class="fija" src="/test/img/fija-portada-2-800.webp" srcset="/test/img/fija-portada-2-800.webp 800w, /test/img/fija-portada-2-1300.webp 1300w" sizes="(max-width: 860px) 130vw, 70vw" width="1300" height="1300" alt="Pol Morera señala a cámara con un micro en la mano, detrás de una cámara con la pantalla abierta" fetchpriority="high"></div>
    <div class="telon" id="telon" aria-hidden="true"></div>
  </div>
</section>

<section id="capas" class="capas" aria-label="Qué lleva por dentro un vídeo que vende">
  <div class="fijo">
    <div class="caja" id="caja-capas"><img class="fija a" src="/test/img/fija-capas-2.webp" width="900" height="900" loading="lazy" decoding="async" alt="Un vídeo vertical desmontado en capas: el lugar, el gancho, la persona, el subtítulo y el botón"><img class="fija b" src="/test/img/fija-nueve-2.webp" width="900" height="900" loading="lazy" decoding="async" alt="Nueve versiones de un anuncio: tres vídeos con tres ganchos cada uno"></div>
    <div class="pasos">
      ${PASOS.map(([k, t, d], i) => `<div class="paso${i ? "" : " on"}">${k ? `<p class="clave">${k}</p>` : ""}<h2>${t}</h2><p>${d}</p></div>`).join("\n      ")}
      <div class="guia" aria-hidden="true">${PASOS.map((_, i) => `<i${i ? "" : ' class="on"'}></i>`).join("")}</div>
    </div>
  </div>
</section>

<section id="trabajos" class="trabajos">
  <div class="ancho cabecera"><h2>Míralos en marcha</h2><p>Toca uno y lo ves con sonido.</p><div class="flechas"><button id="antes" type="button" aria-label="Vídeos anteriores"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button><button id="despues" type="button" aria-label="Vídeos siguientes"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button></div></div>
  <ul class="pista" id="pista" tabindex="0" aria-label="Vídeos hechos para marcas">
    ${TRAB.map(([m, t, f]) => `<li class="ficha"><div class="cara"><img src="${M}/thumbs/${f}-480.webp" srcset="${M}/thumbs/${f}-320.webp 320w, ${M}/thumbs/${f}-480.webp 480w" sizes="(max-width: 860px) 62vw, 290px" width="480" height="853" loading="lazy" decoding="async" alt="Fotograma del vídeo para ${m}"><button class="ver" type="button" data-v="${M}/v720/${f}-web.mp4" aria-label="Ver el vídeo para ${m}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg></button><span class="penumbra"></span></div><p><b>${m}</b> ${t}</p></li>`).join("\n    ")}
  </ul>
  <div class="logos" role="img" aria-label="Marcas con las que he trabajado: ${LOGOS.map((l) => l[0]).join(", ")}"><div class="cinta" aria-hidden="true">${LOGOS.map((l) => logo(l, 1)).join("")}${LOGOS.map((l) => logo(l, 1)).join("")}</div></div>
</section>

<section id="casos" class="casos">
  <div class="ancho">
    <h2 class="gordo">No solo vídeos bonitos. Vídeos con resultados.</h2>
    <p class="tira">Más de <b>1.000 vídeos</b> para más de <b>300 marcas</b>, con más de <b>80&nbsp;millones</b> de visualizaciones.</p>
    <article class="caso uno" data-ver><p class="cifra">390</p><div><h3>conversiones con una creatividad en TikTok Ads</h3><p>En tres meses, para MasterD. Los vídeos tenían que ser muy cortos, muy rápidos y muy directos.</p><a class="enlace" href="/casos/masterd-tiktok-ads/">Ver el caso de MasterD</a></div></article>
    <article class="caso dos" data-ver><div><h3>15 % de conversión en los leads de Dogfy Diet</h3><p>Dos años creando piezas para cada momento del año.</p><a class="enlace" href="/casos/dogfy-diet/">Ver el caso de Dogfy Diet</a></div>
      <div class="barras"><p><span>Mis vídeos para Dogfy Diet</span><b>15 %</b></p><i style="--v:1"></i><p><span>Media de los anuncios de captación en Meta</span><b>7,72 %</b></p><i class="gris" style="--v:.515"></i><small>Tasa de conversión de los leads. Datos facilitados por Dogfy Diet. Media: campañas de captación en Facebook, todos los sectores (WordStream y LocaliQ, 2025).</small></div></article>
    <article class="caso tres" data-ver><p class="cifra">2 años<br>y 7 meses</p><div><h3>haciendo vídeo para grandes marcas con Apple Tree</h3><p>Corporativos, dinámicos, hablando a cámara y entrevistas en la calle.</p><a class="enlace" href="/casos/apple-tree/">Ver el caso de Apple Tree</a></div></article>
    <div class="citas"><blockquote class="g"><p>«Pilla al momento lo que quieres, y si no, lo resuelve. Súper atento, servicial y rápido. Toque natural y auténtico, y la cámara le quiere.»</p><footer>BIG School</footer></blockquote><blockquote><p>«Ha dado el tono, narrativa y ritmo que buscábamos. 100% satisfechos.»</p><footer>Marc Avila, Efizent</footer></blockquote></div>
  </div>
</section>

<section id="proceso" class="proceso">
  <div class="ancho"><h2 class="gordo">De la llamada al vídeo, en cuatro tomas</h2><p class="tira">No necesitas saber de marketing ni preparar nada.</p>
  <ol class="tomas">${TOMAS.map(([d, t, x, u], i) => `<li class="claqueta" data-ver><div class="brazo" aria-hidden="true"></div><div class="base" aria-hidden="true"></div><div class="pizarra"><p class="datos"><span>Toma ${i + 1}</span><span>${d}</span></p><h3>${t}</h3><p>${x}</p><p class="tu">Tú: ${u}</p></div></li>`).join("")}</ol></div>
</section>

<section class="quien">
  <div class="ancho rej"><div class="hondo" id="hondo"><img class="f" src="/test/img/podcast-1.webp" alt="" width="261" height="332" loading="lazy" decoding="async"><img class="p" src="/test/img/pol-micro-1.webp" srcset="/test/img/pol-micro-560-1.webp 560w, /test/img/pol-micro-1.webp 900w" sizes="(max-width: 860px) 90vw, 520px" width="900" height="1145" loading="lazy" decoding="async" alt="Pol Morera, creador UGC hombre en España, hablando ante un micro"></div>
  <div><h2>Hacía UGC cuando en España casi nadie sabía qué era.</h2><p>Soy Pol Morera. Fui uno de los primeros creadores UGC de España y el primer UGC hombre.</p><p>Tantos años me han dado algo que no se aprende rápido: saber qué hace que alguien deje de hacer scroll y qué se quema en dos semanas. Eso es lo que pongo en cada vídeo que hago con mi equipo para tu marca.</p><a class="enlace" href="/sobre-mi/">Mi historia</a></div></div>
</section>

<section id="dudas" class="claro dudas"><div class="ancho rej2"><h2>Lo que me preguntan antes de empezar</h2><div>${FAQ.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join("")}</div></div></section>

<section id="cierre" class="cierre"><div class="ancho rej3"><div class="texto2"><h2>Ahora, tu negocio.</h2><p class="entra">Te digo qué 3 vídeos necesita. Gratis y en 2 días.</p><div class="ctas">${boton()}</div><p class="nota">Respondemos en menos de 24 horas. Desde Barcelona para toda España.</p></div>
  <div class="caja" id="caja-cierre"><img class="fija" src="/test/img/fija-cierre-2.webp" width="900" height="900" loading="lazy" decoding="async" alt=""></div></div></section>
</main>
<footer class="pie"><div class="ancho"><p>© 2026 Pol Morera Productions · Barcelona</p><p><a href="mailto:hello@polmorera.es">hello@polmorera.es</a><a href="/">Web actual</a><a href="/politica-privacidad/">Privacidad</a><a href="/aviso-legal/">Aviso legal</a></p></div></footer>
<div class="franja" aria-hidden="true"></div>
<div class="barra" id="barra" inert><p>Te digo qué 3 vídeos necesita tu negocio. Gratis y en 2 días.</p>${boton()}</div>
<script type="module" src="/test/${main}"></script>
</body>
</html>
`;
