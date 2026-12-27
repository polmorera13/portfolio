import { crearEscena } from "./escena.js";

const $ = (q) => document.querySelector(q);
const $$ = (q) => [...document.querySelectorAll(q)];
const OSC = "#0d1b2a", CLA = "#f4f6f9";
const MARCAS = [
  { n: "Pepsi", que: "Refrescos", clave: "pepsi", id: "pepsi-lime-fighter-12-26", color: "#0a3cc2", tinta: CLA },
  { n: "Dogfy Diet", que: "Comida para perros", clave: "dogfy", id: "dogfy-black-friday-11-26", color: "#ef6948", tinta: OSC },
  { n: "Google Gemini", que: "Tecnología", clave: "gemini", id: "gemini-cena-navidad-11-26", color: "#1a68d8", tinta: CLA },
  { n: "Vestadium", que: "Inversión y deporte", clave: "vestadium", id: "vestadium-que-es-11-26", color: "#ccff03", tinta: "#1c1c1b" },
  { n: "Yadea", que: "Motos eléctricas", clave: "yadea", id: "yadea-regalos-12-26", color: "#ff5f00", tinta: OSC },
  { n: "Bezoya", que: "Agua", clave: "bezoya", id: "bezoya-laponia-12-26", color: "#00aae4", tinta: OSC },
  { n: "Mintos", que: "Finanzas", clave: "mintos", id: "mintos-bonos-11-26", color: "#255a3c", tinta: CLA },
  { n: "Daikin", que: "Climatización", clave: "daikin", id: "daikin-aerotermia-11-26", color: "#8fc9ec", tinta: OSC },
];
const HORIZ = [
  { clave: "h-braun", id: "braun-nevo-11-26" },
  { clave: "h-dogfy", id: "dogfy-corporativo-12-26" },
  { clave: "h-ecoembes", id: "ecoembes-navidad-linkedin-12-26" },
];
const N = MARCAS.length;
const reducido = matchMedia("(prefers-reduced-motion: reduce)").matches;
const estado = { activa: 0, horizontal: 0, arrastre: null, pausa: false };
const mod = (i) => ((i % N) + N) % N;

/* trabajos */
const seccion = $("#trabajos"), lista = $("#marcas");
lista.innerHTML = MARCAS.map((m, i) => `<li><button type="button" data-i="${i}">${m.n}</button></li>`).join("");
const botones = [...lista.querySelectorAll("button")];
function elige(i) {
  let d = mod(i) - mod(estado.activa);
  if (d > N / 2) d -= N;
  if (d < -N / 2) d += N;
  estado.activa += d;
  const m = MARCAS[mod(i)];
  seccion.style.setProperty("--c", m.color);
  seccion.style.setProperty("--t", m.tinta);
  $("#nombre").textContent = m.n;
  $("#que").textContent = m.que;
  $("#respaldo").src = `/test/v/${m.clave}.webp`;
  $("#respaldo").alt = `Vídeo de Pol Morera para ${m.n}`;
  botones.forEach((b, k) => b.setAttribute("aria-pressed", k === mod(i)));
}
botones.forEach((b) => b.addEventListener("click", () => elige(+b.dataset.i)));
$("#ant").addEventListener("click", () => elige(estado.activa - 1));
$("#sig").addEventListener("click", () => elige(estado.activa + 1));
elige(0);

/* arrastrar los móviles con el ratón o el dedo; el scroll vertical sigue siendo el del navegador */
const zona = $("#escenario");
let ini = null;
zona.addEventListener("pointerdown", (e) => {
  if (!e.button) ini = { x: e.clientX, a: estado.activa, t: performance.now(), m: false };
});
addEventListener("pointermove", (e) => {
  if (!ini) return;
  const dx = e.clientX - ini.x;
  if (!ini.m && Math.abs(dx) < 6) return;
  if (!ini.m) { ini.m = true; zona.classList.add("mueve"); }
  estado.arrastre = ini.a - dx / (zona.offsetHeight * 0.42);
});
addEventListener("pointerup", (e) => {
  if (!ini) return;
  const { m, x, a, t } = ini;
  ini = null;
  zona.classList.remove("mueve");
  if (m) {
    const dx = e.clientX - x, v = dx / Math.max(1, performance.now() - t);
    let n = Math.round(estado.arrastre ?? a);
    if (n === a && Math.abs(v) > 0.35) n = a - Math.sign(v);
    estado.arrastre = null;
    elige(n);
    return;
  }
  const r = zona.getBoundingClientRect(), p = (e.clientX - r.left) / r.width;
  if (p < 0.27) elige(a - 1);
  else if (p > 0.73) elige(a + 1);
  else abre(MARCAS[mod(a)].id, false);
});
addEventListener("pointercancel", () => { ini = null; estado.arrastre = null; zona.classList.remove("mueve"); });

/* empresa */
const eb = $$("#elige button");
eb.forEach((b, i) => b.addEventListener("click", () => {
  estado.horizontal = i;
  eb.forEach((o, k) => o.setAttribute("aria-pressed", k === i));
  $("#respaldo-h").src = `/test/v/${HORIZ[i].clave}.webp`;
}));
$("#ver-h").addEventListener("click", () => abre(HORIZ[estado.horizontal].id, true));
$("#ver").addEventListener("click", () => abre(MARCAS[mod(estado.activa)].id, false));

/* vídeo entero, con sonido */
const dlg = $("#cine"), vid = dlg.querySelector("video");
function abre(id, h) {
  vid.poster = `https://media.polmorera.es/thumbs/${id}-${h ? 960 : 480}.webp`;
  vid.src = `https://media.polmorera.es/v720/${id}-web.mp4`;
  dlg.classList.toggle("h", h);
  estado.pausa = true;
  dlg.showModal();
  vid.play().catch(() => {});
}
dlg.addEventListener("close", () => { vid.pause(); vid.removeAttribute("src"); vid.load(); estado.pausa = false; });
dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });

/* el 3D arranca solo si el equipo puede; si no, la página se queda con las fotos */
try {
  window.__escena = crearEscena({
    lienzo: $("#lienzo"), marcas: MARCAS, horizontales: HORIZ,
    atlas: { url: "/test/img/mural.webp", cols: 8, filas: 5, n: 39 }, estado, reducido,
  });
} catch (e) {
  console.warn("Sin 3D:", e.message);
  document.documentElement.classList.remove("gl");
}
window.__estado = estado;
