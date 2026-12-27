// Página de prueba: escena de marcas y vídeo dentro del portátil. El scroll es el del navegador, sin tocarlo.
(() => {
  const M = "https://media.polmorera.es", $ = (s) => document.querySelector(s);
  const quieto = matchMedia("(prefers-reduced-motion: reduce)").matches || navigator.connection?.saveData;
  const movil = matchMedia("(max-width: 860px)");
  const OSC = "#0d1b2a", CLA = "#f4f6f9";
  const T = [
    ["Dogfy Diet", "Comida para perros", "dogfy-black-friday-11-26", "#ef6948", OSC],
    ["Pepsi", "Refrescos", "pepsi-lime-fighter-12-26", "#0a3cc2", CLA],
    ["Vestadium", "Inversión en deporte", "vestadium-que-es-11-26", "#ccff03", "#1c1c1b"],
    ["Google Gemini", "Inteligencia artificial", "gemini-cena-navidad-11-26", "#1a68d8", CLA],
    ["Yadea", "Motos eléctricas", "yadea-regalos-12-26", "#ff5f00", OSC],
    ["Bezoya", "Agua mineral", "bezoya-laponia-12-26", "#00aae4", OSC],
    ["Mintos", "Inversión", "mintos-bonos-11-26", "#255a3c", CLA],
    ["Daikin", "Climatización", "daikin-aerotermia-11-26", "#e5f4fc", "#004b7a"],
  ];
  const escena = $("#trabajos"), pista = $("#pista"), lista = $("#marcas"), son = $("#son");
  let act = 0, sonido = false, enVista = false;
  const url = (f) => `${M}/v720/${f}-web.mp4`;

  T.forEach(([n, s, f], i) => {
    const li = document.createElement("li");
    li.innerHTML = `<button type="button" aria-pressed="false">${n}<small>${s}</small></button>`;
    li.firstChild.onclick = () => ir(i);
    lista.append(li);
    const c = document.createElement("li");
    c.className = "carta";
    c.innerHTML = `<div class="marco"><img src="${M}/thumbs/${f}-480.webp" width="480" height="853" alt="Vídeo de Pol Morera para ${n}" loading="lazy" decoding="async"></div><p class="rotulo">${n}<small>${s}</small></p>`;
    c.onclick = () => (i === act ? alterna() : ir(i));
    pista.append(c);
  });
  const cartas = [...pista.children], botones = [...lista.querySelectorAll("button")];

  function video(i) {
    const marco = cartas[i].querySelector(".marco");
    let v = marco.querySelector("video");
    if (!v) {
      v = Object.assign(document.createElement("video"), { src: url(T[i][2]), loop: true, muted: true, playsInline: true, preload: "auto" });
      v.setAttribute("playsinline", ""); marco.append(v);
    }
    return v;
  }
  function reproduce() {
    cartas.forEach((c, i) => { if (i !== act) c.querySelector("video")?.remove(); });
    if (!enVista) return void cartas[act].querySelector("video")?.pause();
    if (quieto && !sonido) return;
    const v = video(act); v.muted = !sonido;
    v.play().catch(() => { v.muted = true; pon(false); v.play().catch(() => {}); });
  }
  function pon(s) { sonido = s; son.setAttribute("aria-pressed", s); son.textContent = s ? "Quitar sonido" : "Ver con sonido"; }
  function alterna() { pon(!sonido); if (sonido && quieto) enVista = true; reproduce(); if (!sonido && quieto) cartas[act].querySelector("video")?.pause(); }
  function pinta() {
    const L = T.length, [, , , c, t] = T[act];
    escena.style.setProperty("--c", c); escena.style.setProperty("--t", t);
    cartas.forEach((k, i) => {
      let d = i - act; if (d > L / 2) d -= L; if (d < -L / 2) d += L;
      k.style.setProperty("--d", d); k.style.setProperty("--n", Math.abs(d)); k.toggleAttribute("data-lejos", d < -1 || d > 2);
    });
    botones.forEach((b, i) => b.setAttribute("aria-pressed", i === act));
  }
  function ir(i, desdeScroll) {
    act = (i + T.length) % T.length; pinta(); reproduce();
    if (movil.matches && !desdeScroll) { const c = cartas[act]; pista.scrollTo({ left: c.offsetLeft - (pista.clientWidth - c.offsetWidth) / 2, behavior: quieto ? "auto" : "smooth" }); }
  }
  $("#ant").onclick = () => ir(act - 1); $("#sig").onclick = () => ir(act + 1); son.onclick = alterna;
  let espera;
  pista.addEventListener("scroll", () => {
    if (!movil.matches) return; clearTimeout(espera);
    espera = setTimeout(() => {
      const m = pista.scrollLeft + pista.clientWidth / 2; let k = 0, mejor = 1e9;
      cartas.forEach((c, i) => { const d = Math.abs(c.offsetLeft + c.offsetWidth / 2 - m); if (d < mejor) { mejor = d; k = i; } });
      if (k !== act) ir(k, true);
    }, 90);
  }, { passive: true });
  new IntersectionObserver(([e]) => { enVista = e.isIntersecting; if (!enVista && sonido) pon(false); reproduce(); }, { threshold: 0.35 }).observe(pista);
  pinta();

  // Vídeo dentro del portátil: se deforma a las cuatro esquinas de la pantalla de la foto
  const porta = $("#porta"), pan = $("#pantalla"), W = 800, H = 500;
  const Q = [[327, 954], [1088, 1008], [1062, 1488], [284, 1432]].map(([x, y]) => [x / 1305, y / 1833]);
  function encaja() {
    const w = porta.offsetWidth, h = porta.offsetHeight, [a, b, c, d] = Q.map(([x, y]) => [x * w, y * h]);
    const dx1 = b[0] - c[0], dx2 = d[0] - c[0], dx3 = a[0] - b[0] + c[0] - d[0], dy1 = b[1] - c[1], dy2 = d[1] - c[1], dy3 = a[1] - b[1] + c[1] - d[1];
    const det = dx1 * dy2 - dx2 * dy1, g = (dx3 * dy2 - dx2 * dy3) / det, k = (dx1 * dy3 - dx3 * dy1) / det;
    const m = [(b[0] - a[0] + g * b[0]) / W, (b[1] - a[1] + g * b[1]) / W, 0, g / W, (d[0] - a[0] + k * d[0]) / H, (d[1] - a[1] + k * d[1]) / H, 0, k / H, 0, 0, 1, 0, a[0], a[1], 0, 1];
    pan.style.transform = `matrix3d(${m.map((n) => n.toFixed(8)).join()})`; pan.classList.add("ya");
  }
  new ResizeObserver(encaja).observe(porta); encaja();
  let vp = null, actual = "braun-nevo-11-26", dentro = false;
  function portatil() {
    if (!dentro || quieto) return void vp?.pause();
    if (!vp) { vp = Object.assign(document.createElement("video"), { muted: true, loop: true, playsInline: true }); vp.setAttribute("playsinline", ""); pan.append(vp); }
    if (!vp.src.includes(actual)) vp.src = url(actual);
    vp.play().catch(() => {});
  }
  $("#elige").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return; actual = b.dataset.v;
    $("#elige").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b));
    $("#poster").src = `${M}/thumbs/${actual}-960.webp`; portatil();
  });
  new IntersectionObserver(([e]) => { dentro = e.isIntersecting; portatil(); }, { threshold: 0.3 }).observe(porta);
})();
