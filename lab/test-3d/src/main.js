// Lo que no es 3D: progreso del scroll, carrusel, claquetas y carga diferida de la escena.
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const raiz = document.documentElement, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const quieto = matchMedia("(prefers-reduced-motion: reduce)").matches, movil = matchMedia("(max-width: 860px)").matches;
const IMG = "/test/img/";
const portada = $("#portada"), capas = $("#capas"), cierre = $("#cierre");
const cajaP = $("#caja-portada"), cajaC = $("#caja-capas"), cajaF = $("#caja-cierre");
const textoP = $("#portada .texto"), pasos = $$("#capas .paso"), puntos = $$("#capas .guia i");
const telon = $("#telon"), suave = (x, a, b) => { const t = clamp((x - a) / (b - a)); return (t * t * (3 - 2 * t)).toFixed(3); };
let escena = null, ultimo = -1;

// ── Progreso ──
const lee = () => {
  const vh = innerHeight, r = portada.getBoundingClientRect(), c = capas.getBoundingClientRect(), f = cierre.getBoundingClientRect();
  const fijo = raiz.classList.contains("pin");
  const p = fijo ? clamp(-r.top / Math.max(1, r.height - vh)) : 0;
  const pc = fijo ? clamp(-c.top / Math.max(1, c.height - vh)) : 0;
  const N = pasos.length;
  if (fijo) {
    const cf = clamp((vh - f.top) / Math.min(vh, f.height)); if (f.top < vh) cierre.style.setProperty("--l", suave(cf, 0.3, 0.8));
    const o = clamp(1 - p * 2.6); textoP.style.opacity = o; textoP.style.transform = `translate3d(0,${(-p * 90).toFixed(1)}px,0)`; textoP.style.visibility = o ? "visible" : "hidden";
    telon.style.opacity = suave(p, 0.3, 0.86); if (enP !== p < 0.26) { enP = p < 0.26; pb(); } raiz.classList.toggle("cine", p > 0.12 && capas.getBoundingClientRect().bottom > vh * 0.9);
    const act = Math.min(N - 1, Math.floor(pc * N));
    if (act !== ultimo) { ultimo = act; pasos.forEach((e, i) => { e.classList.toggle("on", i === act); e.classList.toggle("ya", i < act); }); puntos.forEach((e, i) => e.classList.toggle("on", i === act)); capas.dataset.paso = act; }
  }
  const viva = fijo && c.top <= 1; capas.classList.toggle("viva", viva);
  if (!escena) return;
  const vis = (q) => q.bottom > 0 && q.top < vh, e = escena.est, caja = (el, rel) => { const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, rel }; };
  if (viva && vis(c)) {
    e.momento = "capas"; e.caja = caja(cajaC, movil ? 1.25 : 1.05); e.entra = clamp(0.25 + (pc * N) / 0.45);
    const x = pc * N, i = Math.floor(x); e.paso = Math.min(N - 1, i); escena.activa(true);
  } else if (vis(r)) { e.momento = "plato"; e.p = p; e.caja = caja(cajaP, 1); if (movil && e.caja.h > e.caja.w) { e.caja.y += e.caja.h - e.caja.w; e.caja.h = e.caja.w; } escena.activa(true); }
  else if (vis(f)) { e.momento = "cierre"; e.caja = caja(cajaF, movil ? 0.92 : 1); e.p = clamp((vh - f.top) / Math.min(vh, f.height)); escena.activa(true); }
  else escena.activa(false);
};
let pend = false; const pide = () => { if (!pend) { pend = true; requestAnimationFrame(() => { pend = false; lee(); }); } };
addEventListener("scroll", pide, { passive: true });

// ── Escena: después de cargar la página y sin estorbar ──
// Un único contexto: si el equipo solo puede dibujar por software, se queda la versión fija
const contexto = (c) => { try { return c.getContext("webgl2", { alpha: true, antialias: true, depth: true, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: "high-performance", failIfMajorPerformanceCaveat: !/[?&]fuerza/.test(location.search) }); } catch { return null; } };
const suelta = () => { raiz.classList.remove("pin", "cine"); textoP.style.cssText = ""; telon.style.opacity = 0; cierre.style.removeProperty("--l"); }; // sin 3D: página normal con imágenes fijas
async function arranca() {
  if (!raiz.classList.contains("pin")) return;
  const canvas = $("#lienzo"), context = contexto(canvas);
  if (!context) { suelta(); return; }
  try {
    const { crear } = await import("./scene.js");
    const e = await crear({ canvas, context, img: IMG, movil });
    const mide = () => e.medir(canvas.clientWidth, canvas.clientHeight); mide();
    escena = e; lee(); if (!e.est.caja) e.est.caja = { x: 0, y: 0, w: 10, h: 10 };
    e.primera(); raiz.classList.add("gl");
    let w = innerWidth; addEventListener("resize", () => { if (innerWidth !== w || !movil) { w = innerWidth; mide(); } pide(); });
    canvas.addEventListener("webglcontextlost", (v) => { v.preventDefault(); e.activa(false); escena = null; raiz.classList.remove("gl"); });
    if (matchMedia("(hover: hover)").matches) addEventListener("pointermove", (v) => { e.est.mx = (v.clientX / innerWidth) * 2 - 1; e.est.my = (v.clientY / innerHeight) * 2 - 1; }, { passive: true });
    for (const c of [cajaP, cajaF]) c.addEventListener("click", () => e.dispara());
    window.__t3d = e;
  } catch (err) { console.warn("3D no disponible:", err); if (!escena) suelta(); }
}
// En el móvil la escena espera al primer gesto: hasta entonces se ve su mismo fotograma, en imagen
const GESTOS = ["touchstart", "pointerdown", "scroll", "keydown", "wheel"];
const alGesto = () => { const va = () => { GESTOS.forEach((g) => removeEventListener(g, va)); setTimeout(arranca, 0); }; if (scrollY > 4) return va(); GESTOS.forEach((g) => addEventListener(g, va, { passive: true })); };
const prepara = () => { if (!raiz.classList.contains("pin")) return; if (!window.WebGL2RenderingContext) return suelta(); if (!movil) return arranca(); import("./scene.js").catch(() => {}); alGesto(); };
const luego = () => (window.requestIdleCallback ? requestIdleCallback(prepara, { timeout: 2500 }) : setTimeout(prepara, 400));
if (document.readyState === "complete") luego(); else addEventListener("load", luego, { once: true });

// ── Trabajos: carrusel con profundidad ──
const pista = $("#pista"), fichas = $$("#pista .ficha");
if (!quieto) {
  let p2 = false; for (const f of fichas) f.sombra = $(".penumbra", f);
  const gira = () => { p2 = false; const m = pista.scrollLeft + pista.clientWidth / 2; for (const f of fichas) { const d = clamp((f.offsetLeft + f.offsetWidth / 2 - m) / (f.offsetWidth * 1.15), -3, 3), a = Math.abs(d); f.firstElementChild.style.transform = `perspective(1100px) translate3d(${(-d * 7).toFixed(1)}%,0,${(-a * 70).toFixed(0)}px) rotateY(${(-clamp(d, -1.6, 1.6) * 24).toFixed(1)}deg)`; f.style.zIndex = 20 - Math.round(a * 4); f.sombra.style.opacity = clamp(a * 0.42 - 0.08, 0, 0.72).toFixed(2); } };
  const pg = () => { if (!p2) { p2 = true; requestAnimationFrame(gira); } };
  pista.addEventListener("scroll", pg, { passive: true }); addEventListener("resize", pg); gira();
}
const mueve = (n) => { const w = fichas[1].offsetLeft - fichas[0].offsetLeft; pista.scrollBy({ left: n * w, behavior: quieto ? "auto" : "smooth" }); };
const bA = $("#antes"), bD = $("#despues"), topes = () => { const x = pista.scrollLeft, f = pista.scrollWidth - pista.clientWidth; for (const [b, no, otro] of [[bA, x < 8, bD], [bD, x > f - 8, bA]]) if (b.disabled !== no) { const tenia = document.activeElement === b; b.disabled = no; if (no && tenia) otro.focus({ preventScroll: true }); } };
pista.addEventListener("scroll", topes, { passive: true }); addEventListener("resize", topes); topes();
bA.addEventListener("click", () => mueve(-1)); bD.addEventListener("click", () => mueve(1));
const para = () => $$("#pista video").forEach((v) => { const b = v.closest(".cara"); v.pause(); v.remove(); b.classList.remove("viendo"); });
$$("#pista .ver").forEach((b) => b.addEventListener("click", () => {
  para(); const cara = b.closest(".cara"), f = b.closest(".ficha"), v = document.createElement("video");
  Object.assign(v, { src: b.dataset.v, controls: true, playsInline: true, autoplay: true, poster: $("img", cara).currentSrc }); v.setAttribute("aria-label", b.getAttribute("aria-label"));
  cara.append(v); cara.classList.add("viendo"); pista.scrollTo({ left: f.offsetLeft + f.offsetWidth / 2 - pista.clientWidth / 2, behavior: quieto ? "auto" : "smooth" }); v.focus({ preventScroll: true }); v.play().catch(() => {});
}));
new IntersectionObserver((e) => { if (!e[0].isIntersecting) para(); }).observe(pista);

// ── Claquetas, barras y fotos: se activan al verse ──
const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("visto"); io.unobserve(e.target); } }), { threshold: 0.45 });
$$("[data-ver]").forEach((e) => io.observe(e));
const foto = $("#hondo");
if (!quieto) { const h = () => { const b = foto.getBoundingClientRect(); if (b.bottom < 0 || b.top > innerHeight) return; const k = clamp((b.top + b.height / 2 - innerHeight / 2) / innerHeight, -1, 1); foto.style.setProperty("--k", k.toFixed(3)); }; addEventListener("scroll", () => requestAnimationFrame(h), { passive: true }); h(); }

// ── Barra fija del móvil: aparece al pasar la portada y se esconde en el cierre ──
const barra = $("#barra"); let enP = true, enF = false; const pb = () => { const v = !enP && !enF; barra.classList.toggle("on", v); barra.inert = !v; };
new IntersectionObserver((e) => { if (!raiz.classList.contains("pin")) { enP = e[0].isIntersecting; pb(); } }).observe($("#ctas-portada"));
new IntersectionObserver((e) => { enF = e[0].isIntersecting; pb(); }, { threshold: 0.15 }).observe(cierre);
lee();
