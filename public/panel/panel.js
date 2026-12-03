/* Panel de Pol · polmorera.es/panel
   Habla con api.polmorera.es (/api/panel/*). Las órdenes las recoge el agente del PC. */
(() => {
  const API = location.hostname === "localhost" || location.hostname === "127.0.0.1"
    ? (localStorage.getItem("panel_api") || "http://localhost:8080")
    : "https://api.polmorera.es";
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  let token = localStorage.getItem("panel_token") || "";
  let estado = { tareas: [], ordenes: [], resumen: null, latido: null };
  const abiertos = new Set(JSON.parse(sessionStorage.getItem("panel_abiertos") || "[]"));
  const guardarAbiertos = () => sessionStorage.setItem("panel_abiertos", JSON.stringify([...abiertos]));

  // ── API ──────────────────────────────────────────────────────────────────
  async function api(ruta, opts = {}) {
    const headers = { Authorization: "Bearer " + token };
    let body = opts.body;
    if (body && !(body instanceof FormData)) { headers["Content-Type"] = "application/json"; body = JSON.stringify(body); }
    const r = await fetch(API + "/api/panel" + ruta, { method: opts.method || (body ? "POST" : "GET"), headers, body });
    if (r.status === 401) { salir(); throw new Error("sesión"); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "Error " + r.status);
    return j;
  }

  // ── Login ────────────────────────────────────────────────────────────────
  function salir() {
    token = ""; localStorage.removeItem("panel_token");
    $("#app").hidden = true; $("#shBar").hidden = true; $("#login").hidden = false; $("#pass").focus();
  }
  $("#loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("#loginErr").textContent = "";
    try {
      const r = await fetch(API + "/api/panel/login", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: $("#pass").value }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "No se pudo entrar");
      token = j.token; localStorage.setItem("panel_token", token);
      $("#pass").value = "";
      arrancar();
    } catch (err) { $("#loginErr").textContent = err.message; }
  });
  $("#salir").addEventListener("click", salir);

  // ── Dictado por voz (Chrome, Edge, Safari) ──────────────────────────────
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let grabando = null;
  function dictar(btn, textarea) {
    if (!SR) { alert("Este navegador no permite dictar. Usa Chrome o Safari, o el micro del teclado del móvil."); return; }
    if (grabando) { grabando.stop(); return; }
    const rec = new SR();
    rec.lang = "es-ES"; rec.continuous = true; rec.interimResults = true;
    const base = textarea.value ? textarea.value.replace(/\s*$/, " ") : "";
    let final = "";
    rec.onresult = (ev) => {
      let interino = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const t = ev.results[i][0].transcript;
        if (ev.results[i].isFinal) final += t; else interino += t;
      }
      textarea.value = base + final + interino;
    };
    rec.onend = () => { btn.classList.remove("rec"); grabando = null; textarea.value = base + final; textarea.focus(); };
    rec.onerror = (e) => { if (e.error === "not-allowed") alert("Da permiso al micrófono para dictar."); };
    rec.start(); grabando = rec; btn.classList.add("rec");
  }

  // ── Compositores (uno por área) ─────────────────────────────────────────
  $$(".composer").forEach((host) => {
    host.appendChild($("#tplComposer").content.cloneNode(true));
    const ta = $("textarea", host), mic = $(".mic", host), send = $(".send", host);
    const adj = $(".adj", host), file = $("input[type=file]", host), fname = $(".fname", host);
    ta.placeholder = host.dataset.ph || "";
    if (host.dataset.file) adj.hidden = false;
    file.addEventListener("change", () => { fname.textContent = file.files[0] ? file.files[0].name : "Adjuntar"; });
    mic.addEventListener("click", () => dictar(mic, ta));
    const enviar = async () => {
      if (!ta.value.trim() && !file.files[0]) return;
      if (grabando) grabando.stop();
      send.disabled = true;
      try {
        const fd = new FormData();
        fd.append("area", host.dataset.area);
        fd.append("texto", ta.value.trim());
        if (file.files[0]) fd.append("archivo", file.files[0]);
        const o = await api("/ordenes", { body: fd });
        ta.value = ""; file.value = ""; fname.textContent = "Adjuntar";
        abiertos.add(o.id); guardarAbiertos();
        await refrescar();
      } catch (e) { alert(e.message); }
      send.disabled = false;
    };
    send.addEventListener("click", enviar);
    ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) enviar(); });
  });

  $("#revisar").addEventListener("click", async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    try {
      const fd = new FormData();
      fd.append("area", "correo"); fd.append("tipo", "resumen");
      fd.append("texto", "Revisa los dos correos y actualiza el resumen de lo que ha llegado.");
      await api("/ordenes", { body: fd });
      await refrescar();
    } catch (err) { alert(err.message); }
    b.disabled = false;
  });

  // ── Tareas: tablero ─────────────────────────────────────────────────────
  const PALETA = ["#4A90D9", "#2D6FB8", "#6C8EBF", "#3E7CB1", "#5AA0E0", "#2C3E50", "#4C7FA8", "#3A6EA5"];
  const colorDe = (s) => { let h = 0; for (const c of String(s || "?")) h = (h * 31 + c.charCodeAt(0)) >>> 0; return PALETA[h % PALETA.length]; };
  const iniciales = (s) => String(s || "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

  $("#nuevaTarea").addEventListener("submit", async (e) => {
    e.preventDefault();
    const titulo = $("#tTitulo").value.trim();
    if (!titulo) return;
    await api("/tareas", { body: { titulo, cliente: $("#tCliente").value.trim() } });
    $("#tTitulo").value = ""; $("#tCliente").value = "";
    refrescar();
  });
  function pintarTareas() {
    const activas = estado.tareas.filter((t) => !t.hecha);
    const hechas = estado.tareas.filter((t) => t.hecha).sort((a, b) => (b.hecha_en || "").localeCompare(a.hecha_en || ""));
    const total = estado.tareas.length || 1;
    $("#nTareas").textContent = `${activas.length} abiertas · ${hechas.length} hechas`;
    $("#progFill").style.width = Math.round((hechas.length / total) * 100) + "%";
    $("#board").innerHTML = activas.map((t) => {
      const base = t.cliente || t.titulo;
      return `<div class="tcard" data-id="${t.id}">
        <div class="tav" style="background:${colorDe(base)}">${esc(iniciales(base))}</div>
        <div class="tt">${esc(t.titulo)}</div>
        ${t.cliente ? `<div class="cl">${esc(t.cliente)}</div>` : ""}
        ${t.origen === "claude" ? `<div class="ia">añadida por Claude</div>` : ""}
        <input type="checkbox" class="chk" data-tarea="${t.id}" aria-label="Marcar como hecha" title="Marcar como hecha">
        <button class="x" data-borrar="${t.id}">Borrar</button>
      </div>`;
    }).join("") || '<p class="vacio">Todo hecho 🎉</p>';
    $("#nHechas").textContent = hechas.length ? `(${hechas.length})` : "";
    $("#hechas").innerHTML = hechas.map((t) => `<button class="dchip" data-deshacer="${t.id}" title="Volver a abrir"><s>${esc(t.titulo)}</s></button>`).join("")
      || '<span class="vacio">Aún nada.</span>';
  }

  // ── Correo: dos columnas ────────────────────────────────────────────────
  function pintarResumen() {
    const r = estado.resumen;
    if (!r) {
      $$(".mcol .mlist").forEach((u, i) => { if (i % 2 === 0) u.innerHTML = '<li class="vacio">Aún no hay resumen. Pulsa «Revisar ahora».</li>'; });
      return;
    }
    $("#resumenTs").textContent = "actualizado " + hace(r.ts);
    const d = $("#destacado");
    d.hidden = !r.destacado; d.innerHTML = r.destacado ? md(r.destacado) : "";
    for (const col of $$(".mcol")) {
      const c = r.cuentas.find((x) => x.cuenta.toLowerCase().includes(col.dataset.cuenta.split("@")[0].toLowerCase())) || { items: [] };
      const pend = c.items.filter((i) => !i.resuelto).sort((a, b) => b.urgente - a.urgente);
      const sol = c.items.filter((i) => i.resuelto);
      const li = (i) => `<li class="mail ${i.urgente && !i.resuelto ? "urg" : ""}">
          <input type="checkbox" class="chk" data-mail="${i.clave}" ${i.resuelto ? "checked" : ""} aria-label="Solucionado" title="${i.resuelto ? "Volver a pendiente" : "Marcar como solucionado"}">
          <div class="mb"><div class="de">${esc(i.de)} <span class="fe">· ${esc(i.fecha)}</span></div>
          <div class="as">${esc(i.asunto)}</div>
          <div class="rs">${esc(i.resumen)}</div>
          ${i.accion ? `<span class="ac">→ ${esc(i.accion)}</span>` : ""}</div></li>`;
      const [lp, ls] = $$(".mlist", col);
      lp.innerHTML = pend.map(li).join("") || '<li class="vacio">Nada pendiente ✓</li>';
      ls.innerHTML = sol.map(li).join("");
      $(".msol", col).hidden = !sol.length;
      $(".msol summary span", col).textContent = `(${sol.length})`;
      $(".cnt", col).textContent = pend.length ? `${pend.length} pendientes` : "al día";
    }
    const yaEstan = new Set(estado.tareas.map((t) => t.titulo.toLowerCase()));
    const sug = (r.tareas_sugeridas || []).filter((t) => !yaEstan.has(t.titulo.toLowerCase()));
    const s = $("#sugerencias");
    s.hidden = !sug.length;
    s.innerHTML = "Tareas que salen de los correos:" + sug.map((t, i) => `<button data-sug="${i}">+ ${esc(t.titulo)}</button>`).join("");
    $$("[data-sug]", s).forEach((b) => b.addEventListener("click", async () => {
      b.disabled = true;
      await api("/tareas", { body: sug[+b.dataset.sug] });
      refrescar();
    }));
  }

  // ── Casillas y botones (delegados) ──────────────────────────────────────
  document.addEventListener("change", async (e) => {
    const t = e.target;
    if (t.dataset.tarea) {
      const card = t.closest(".tcard"); card.classList.add("saliendo");
      const x = estado.tareas.find((y) => y.id === t.dataset.tarea);
      setTimeout(() => { if (x) { x.hecha = true; x.hecha_en = new Date().toISOString(); } pintarTareas(); }, 250);
      await api("/tareas/" + t.dataset.tarea, { method: "PATCH", body: { hecha: true } }).catch((err) => alert(err.message));
    } else if (t.dataset.mail) {
      const it = estado.resumen?.cuentas.flatMap((c) => c.items).find((i) => i.clave === t.dataset.mail);
      if (it) it.resuelto = t.checked;
      setTimeout(() => { pintarResumen(); pintarMinis(); }, 200);
      await api("/correo/resuelto", { body: { clave: t.dataset.mail, resuelto: t.checked } }).catch((err) => alert(err.message));
    }
  });
  document.addEventListener("click", async (e) => {
    const dz = e.target.closest("[data-deshacer]");
    if (dz) { await api("/tareas/" + dz.dataset.deshacer, { method: "PATCH", body: { hecha: false } }); return refrescar(); }
    const br = e.target.closest("[data-borrar]");
    if (br) { if (confirm("¿Borrar esta tarea?")) { await api("/tareas/" + br.dataset.borrar, { method: "DELETE" }); refrescar(); } return; }
    const t = e.target.closest("[data-toggle]");
    if (t) {
      const id = t.dataset.toggle;
      abiertos.has(id) ? abiertos.delete(id) : abiertos.add(id); guardarAbiertos();
      t.closest(".th").classList.toggle("cerrado", !abiertos.has(id));
      return dibujarLineas();
    }
    const r = e.target.closest("[data-responder]");
    if (r) { const ta = $(`.reply textarea[data-id="${r.dataset.responder}"]`); r.disabled = true; return responder(r.dataset.responder, ta.value); }
    const q = e.target.closest("[data-rapido]");
    if (q) { q.disabled = true; return responder(q.dataset.rapido, q.textContent); }
    const m = e.target.closest("[data-mic]");
    if (m) return dictar(m, $(`.reply textarea[data-id="${m.dataset.mic}"]`));
    const a = e.target.closest("[data-archivar]");
    if (a) { await api("/ordenes/" + a.dataset.archivar + "/archivar", { method: "POST", body: {} }); refrescar(); }
  });
  document.addEventListener("keydown", (e) => {
    if (e.target.matches(".reply textarea") && e.key === "Enter" && !e.shiftKey && !e.isComposing && window.innerWidth > 700) {
      e.preventDefault(); responder(e.target.dataset.id, e.target.value);
    }
  });

  // ── Hilos de órdenes ────────────────────────────────────────────────────
  const ESTADOS = { pendiente: "En cola", en_curso: "Trabajando", respondido: "Listo", error: "Error" };
  const RAPIDOS = {
    editor: ["Súbelo a SwissTransfer y pásame el enlace", "Exporta el final en 4K", "Hazme otra preview"],
    contrato: ["Pásamelo en PDF", "Prepárame el email de respuesta"],
    propuesta: ["Pásame el enlace para el cliente"],
    correo: ["Déjame un borrador de respuesta"],
  };
  const firmas = {};
  // Solo se repinta el hilo que ha cambiado (así no se cortan los vídeos ni lo que escribes)
  function pintarHilos() {
    for (const cont of $$(".threads")) {
      const area = cont.dataset.area;
      const lista = estado.ordenes.filter((o) => o.area === area && !(area === "correo" && o.tipo === "resumen" && o.estado === "respondido"))
        .sort((a, b) => b.actualizada.localeCompare(a.actualizada));
      const vivos = new Set(lista.map((o) => o.id));
      $$(":scope > .th", cont).forEach((el) => { if (!vivos.has(el.dataset.id)) cont.removeChild(el); });
      let prev = null;
      for (const o of lista) {
        const firma = [o.estado, o.progreso, o.titulo, o.mensajes.length].join("|");
        let el = $(`:scope > .th[data-id="${o.id}"]`, cont);
        if (!el || firmas[o.id] !== firma) {
          const ta = el && $(".reply textarea", el);
          const texto = ta ? ta.value : "", foco = ta && document.activeElement === ta;
          const tmp = document.createElement("div"); tmp.innerHTML = hilo(o);
          const nuevo = tmp.firstElementChild;
          if (el) el.replaceWith(nuevo); else cont.appendChild(nuevo);
          el = nuevo; firmas[o.id] = firma;
          const nta = $(".reply textarea", el);
          if (texto) nta.value = texto;
          if (foco) { nta.focus(); nta.setSelectionRange(texto.length, texto.length); }
        }
        if (prev ? prev.nextElementSibling !== el : cont.firstElementChild !== el) prev ? prev.after(el) : cont.prepend(el);
        prev = el;
      }
    }
  }
  function hilo(o) {
    const abierto = abiertos.has(o.id) || o.estado === "en_curso";
    const msgs = o.mensajes.map((m) => `<div class="msg ${m.de}">
        <div class="meta">${m.de === "pol" ? "Tú" : "Claude"} · ${hora(m.ts)}</div>
        ${m.texto ? md(m.texto) : ""}${archivos(m.archivos)}</div>`).join("");
    const rap = (RAPIDOS[o.area] || []).map((t) => `<button data-rapido="${o.id}">${esc(t)}</button>`).join("");
    return `<div class="th ${abierto ? "" : "cerrado"}" data-id="${o.id}">
      <div class="th-h" data-toggle="${o.id}"><span class="t">${esc(o.titulo)}</span>
        <span class="chip ${o.estado}">${ESTADOS[o.estado] || o.estado}</span></div>
      <div class="th-b">
        ${msgs}
        ${o.estado === "en_curso" || o.estado === "pendiente" ? `<div class="prog">${esc(o.estado === "pendiente" ? "En cola, esperando al PC…" : o.progreso || "Trabajando…")}</div>` : ""}
        ${o.estado !== "en_curso" ? `<div class="quick">${rap}<button class="mut" data-archivar="${o.id}">Archivar</button></div>` : ""}
        <div class="reply"><textarea rows="1" data-id="${o.id}" placeholder="Responder o pedir cambios…"></textarea>
          <button type="button" class="mic" data-mic="${o.id}" title="Dictar"><svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2Z"/></svg><span></span></button>
          <button class="send" data-responder="${o.id}">Enviar</button></div>
      </div></div>`;
  }
  function archivos(lista) {
    if (!lista || !lista.length) return "";
    return `<div class="files">${lista.map((a) => {
      if (!a.url) return `<span class="file">📎 ${esc(a.nombre)}</span>`;
      const u = esc(a.url);
      if (a.tipo === "enlace") return `<a class="linkcard" href="${u}" target="_blank" rel="noopener">🔗 <span>${esc(a.nombre || a.url)}</span></a>`;
      if (/\.(mp4|mov|webm|m4v)$/i.test(a.nombre)) return `<video src="${u}" controls playsinline preload="metadata"></video><a class="file" href="${u}" download>⬇ Descargar ${esc(a.nombre)}</a>`;
      if (/\.(jpe?g|png|webp|gif)$/i.test(a.nombre)) return `<a href="${u}" target="_blank" rel="noopener"><img src="${u}" alt="${esc(a.nombre)}" loading="lazy"></a>`;
      return `<a class="file ${/\.pdf$/i.test(a.nombre) ? "pdf" : ""}" href="${u}" target="_blank" rel="noopener" download>⬇ ${esc(a.nombre)}</a>`;
    }).join("")}</div>`;
  }
  async function responder(id, texto) {
    if (!texto.trim()) return;
    if (grabando) grabando.stop();
    const ta = $(`.reply textarea[data-id="${id}"]`); if (ta) ta.value = "";
    await api("/ordenes/" + id + "/mensaje", { body: { texto } }).catch((e) => alert(e.message));
    abiertos.add(id); guardarAbiertos();
    refrescar();
  }

  // ── Biblioteca: contratos para descargar y enlaces de propuestas ────────
  const biblio = {};
  function biblioteca(area, filtro, titulo) {
    const box = $(`[data-lib="${area}"]`);
    const vistos = new Map();
    for (const o of estado.ordenes.filter((x) => x.area === area)) {
      for (const m of o.mensajes) for (const a of m.archivos || []) {
        if (a.url && filtro(a)) vistos.set(a.url, { ...a, ts: m.ts });
      }
    }
    const lista = [...vistos.values()].sort((a, b) => b.ts.localeCompare(a.ts));
    biblio[area] = lista;
    box.hidden = !lista.length;
    const html = `<h3>${titulo}</h3><ul>${lista.map((a) => `<li><a href="${esc(a.url)}" target="_blank" rel="noopener" ${a.tipo === "enlace" ? "" : "download"}>
      ${a.tipo === "enlace" ? "🔗" : "📄"} <span>${esc(a.nombre || a.url)}</span><small>${hora(a.ts)}</small></a></li>`).join("")}</ul>`;
    if (box.innerHTML !== html) box.innerHTML = html;
  }

  // ── Partes de la derecha: la elegida arriba en grande ───────────────────
  let activa = localStorage.getItem("panel_parte") || "correo";
  function activar(k, animar = true) {
    if (!$(`.pane[data-pane="${k}"]`)) k = "correo";
    const cambiar = () => {
      activa = k; localStorage.setItem("panel_parte", k);
      $$(".pane").forEach((p) => p.classList.toggle("activo", p.dataset.pane === k));
    };
    if (animar && document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const vt = document.startViewTransition(cambiar);
      vt.finished.then(dibujarLineas);
    } else { cambiar(); dibujarLineas(); }
    if (window.innerWidth <= 900) $("#stage").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  $$(".pane").forEach((p) => p.addEventListener("click", (e) => {
    if (!p.classList.contains("activo") && !e.target.closest("button,a,input,textarea,label")) activar(p.dataset.pane);
  }));

  // Resúmenes de las tarjetas pequeñas
  function pintarMinis() {
    const ords = estado.ordenes;
    const ult = (a) => ords.filter((o) => o.area === a).sort((x, y) => y.actualizada.localeCompare(x.actualizada))[0];
    const linea = (o) => o ? `<div class="l1">${esc(o.titulo)}<span class="st ${o.estado}">${{ pendiente: "en cola", en_curso: "trabajando", respondido: "listo", error: "error" }[o.estado] || ""}</span></div>` : "";
    const items = estado.resumen ? estado.resumen.cuentas.flatMap((c) => c.items) : [];
    const pend = items.filter((i) => !i.resuelto), urg = pend.filter((i) => i.urgente);
    const minis = {
      correo: estado.resumen
        ? `<div class="big ${urg.length ? "warn" : ""}">${pend.length}</div><div>pendientes${urg.length ? ` · <b>${urg.length} urgentes</b>` : ""}</div><div class="l2 l1">${esc(urg[0]?.de || pend[0]?.de || "")}</div>`
        : `<div>Sin resumen todavía</div>`,
      editor: (() => { const o = ult("editor"); return `<div class="big">${ords.filter((x) => x.area === "editor" && x.estado !== "respondido").length || "—"}</div><div>en marcha</div>${linea(o)}`; })(),
      contrato: `<div class="big">${(biblio.contrato || []).length}</div><div>documentos</div>${linea(ult("contrato"))}`,
      propuesta: `<div class="big">${(biblio.propuesta || []).length}</div><div>publicadas</div>${linea(ult("propuesta"))}`,
    };
    for (const [k, h] of Object.entries(minis)) { const el = $(`[data-mini="${k}"]`); if (el.innerHTML !== h) el.innerHTML = h; }
    const busy = (a) => ords.some((o) => o.area === a && o.estado === "en_curso");
    $$(".pane").forEach((p) => p.classList.toggle("busy", busy(p.dataset.pane)));
    $$(".lines path.flow").forEach((f) => f.classList.toggle("on", busy(f.dataset.for)));
    const t = ords.filter((o) => o.estado === "en_curso");
    $("#brainTxt").textContent = t.length ? "Pensando en: " + t.map((o) => o.titulo).join(" · ") : "Esperando órdenes";
  }

  // Líneas del cerebro a cada caja (al punto más cercano de su borde)
  function dibujarLineas() {
    const svg = $("#lines"), dash = $("#app"), brain = $("#brain");
    if (dash.hidden || getComputedStyle(svg).display === "none") return pintarMinis();
    const D = dash.getBoundingClientRect(), B = brain.getBoundingClientRect();
    const cx = B.left + B.width / 2 - D.left, cy = B.top + B.height / 2 - D.top;
    let html = "";
    for (const el of [$("#tareas"), ...$$(".pane")]) {
      const R = el.getBoundingClientRect();
      const l = R.left - D.left, r = R.right - D.left, t = R.top - D.top, b = R.bottom - D.top;
      const k = el.dataset.pane || "tareas";
      let d, sx, sy, ex, ey;
      if (el.classList.contains("pane") && !el.classList.contains("activo") && t > cy) {
        // tarjeta pequeña de abajo: la línea baja del cerebro y entra por debajo de la tarjeta
        sx = cx; sy = cy + B.height * 0.36;
        ex = (l + r) / 2; ey = b;
        const suelo = b + 11;
        d = `M${sx} ${sy} C${sx} ${suelo} ${sx} ${suelo} ${sx + 30} ${suelo} L${ex - 14} ${suelo} Q${ex} ${suelo} ${ex} ${ey}`;
      } else {
        ex = Math.min(Math.max(cx, l), r); ey = Math.min(Math.max(cy, t + 24), b - 24);
        const izq = ex < cx;
        // sale del borde del cerebro hacia ese lado
        sx = cx + (izq ? -1 : 1) * B.width * 0.44; sy = cy + (ey - cy) * 0.15;
        const dx = (ex - sx) / 2;
        d = `M${sx} ${sy} C${sx + dx} ${sy} ${ex - dx} ${ey} ${ex} ${ey}`;
      }
      const act = k === "tareas" || el.classList.contains("activo");
      html += `<path class="${act ? "act" : ""}" d="${d}"/><path class="flow" data-for="${k}" d="${d}"/><circle cx="${sx}" cy="${sy}" r="4"/><circle cx="${ex}" cy="${ey}" r="4"/>`;
    }
    svg.innerHTML = html;
    pintarMinis();
  }
  window.addEventListener("resize", () => requestAnimationFrame(dibujarLineas));
  new ResizeObserver(() => requestAnimationFrame(dibujarLineas)).observe(document.body);

  // ── Estado del PC ───────────────────────────────────────────────────────
  function pintarAgente() {
    const el = $("#agente"), l = estado.latido;
    const seg = l ? (Date.now() - Date.parse(l.ts)) / 1000 : Infinity;
    const trabajando = estado.ordenes.filter((o) => o.estado === "en_curso");
    el.className = "agente " + (seg > 120 ? "off" : trabajando.length ? "busy" : "on");
    $(".txt", el).textContent = seg > 120
      ? "PC desconectado" + (l ? " · " + hace(l.ts) : "")
      : trabajando.length ? "Trabajando: " + trabajando.map((o) => o.titulo).join(" · ") : "PC conectado";
  }

  // ── Utilidades ──────────────────────────────────────────────────────────
  function esc(s) { return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
  function md(s) {
    const lineas = esc(s).split(/\r?\n/);
    let h = "", lista = false;
    for (let l of lineas) {
      l = l.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/`([^`]+)`/g, "<code>$1</code>")
        .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
        .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
      const li = l.match(/^\s*(?:[-*•]|\d+\.)\s+(.*)/);
      if (li) { if (!lista) { h += "<ul>"; lista = true; } h += "<li>" + li[1] + "</li>"; continue; }
      if (lista) { h += "</ul>"; lista = false; }
      const hd = l.match(/^#{1,4}\s+(.*)/);
      if (hd) h += "<p><strong>" + hd[1] + "</strong></p>"; else if (l.trim()) h += "<p>" + l + "</p>";
    }
    return h + (lista ? "</ul>" : "");
  }
  function hora(ts) { return new Date(ts).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); }
  function hace(ts) {
    const m = Math.round((Date.now() - Date.parse(ts)) / 60000);
    if (m < 1) return "ahora"; if (m < 60) return `hace ${m} min`;
    const h = Math.round(m / 60); if (h < 24) return `hace ${h} h`;
    return hora(ts);
  }

  // ── Bucle ───────────────────────────────────────────────────────────────
  let timer = null;
  async function refrescar() {
    try {
      estado = await api("/estado");
      pintarAgente(); pintarTareas(); pintarResumen(); pintarHilos();
      biblioteca("contrato", (a) => a.tipo !== "enlace" && /\.(pdf|docx?)$/i.test(a.nombre), "Documentos para descargar");
      biblioteca("propuesta", (a) => a.tipo === "enlace", "Mis propuestas");
      dibujarLineas();
    } catch (e) { if (e.message !== "sesión") $(".txt", $("#agente")).textContent = "Sin conexión con la web…"; }
  }
  function arrancar() {
    $("#login").hidden = true; $("#app").hidden = false; $("#shBar").hidden = false;
    activar(activa, false);
    refrescar();
    clearInterval(timer);
    timer = setInterval(() => { if (!document.hidden) refrescar(); }, 6000);
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && token) refrescar(); });
  token ? arrancar() : salir();
})();
