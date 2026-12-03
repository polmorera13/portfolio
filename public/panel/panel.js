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
    $("#app").hidden = true; $("#login").hidden = false; $("#pass").focus();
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

  // ── Pestañas (móvil) ────────────────────────────────────────────────────
  $$("#tabs button").forEach((b) => b.addEventListener("click", () => {
    $$("#tabs button").forEach((x) => x.classList.toggle("on", x === b));
    $$(".col").forEach((c) => c.classList.toggle("on", c.id === b.dataset.col));
    window.scrollTo({ top: 0 });
  }));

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
      textarea.dispatchEvent(new Event("input"));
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
    e.target.disabled = true;
    try {
      const fd = new FormData();
      fd.append("area", "correo"); fd.append("tipo", "resumen");
      fd.append("texto", "Revisa los dos correos y actualiza el resumen de lo que ha llegado.");
      await api("/ordenes", { body: fd });
      await refrescar();
    } catch (err) { alert(err.message); }
    e.target.disabled = false;
  });

  // ── Tareas ──────────────────────────────────────────────────────────────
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
    $("#nTareas").textContent = activas.length + " abiertas";
    $("#nHechas").textContent = "(" + hechas.length + ")";
    const li = (t) => `<li data-id="${t.id}">
        <input type="checkbox" ${t.hecha ? "checked" : ""} aria-label="Hecha">
        <div class="tt">${esc(t.titulo)}${t.cliente ? `<div class="cl">${esc(t.cliente)}${t.origen === "claude" ? " · añadida por Claude" : ""}</div>` : ""}</div>
        <button class="x" title="Borrar">×</button></li>`;
    $("#tareas").innerHTML = activas.map(li).join("") || '<li class="vacio">Todo hecho 🎉</li>';
    $("#hechas").innerHTML = hechas.map(li).join("");
  }
  document.addEventListener("change", async (e) => {
    if (!e.target.matches(".tareas input[type=checkbox]")) return;
    const id = e.target.closest("li").dataset.id;
    const t = estado.tareas.find((x) => x.id === id);
    if (t) { t.hecha = e.target.checked; t.hecha_en = new Date().toISOString(); pintarTareas(); }
    await api("/tareas/" + id, { method: "PATCH", body: { hecha: e.target.checked } }).catch((err) => alert(err.message));
  });
  document.addEventListener("click", async (e) => {
    const x = e.target.closest(".tareas .x");
    if (!x) return;
    const li = x.closest("li");
    if (!confirm("¿Borrar esta tarea?")) return;
    await api("/tareas/" + li.dataset.id, { method: "DELETE" });
    refrescar();
  });

  // ── Resumen de correo ───────────────────────────────────────────────────
  function pintarResumen() {
    const r = estado.resumen;
    if (!r) return;
    $("#resumenTs").textContent = "actualizado " + hace(r.ts);
    let h = r.destacado ? `<div class="destacado">${md(r.destacado)}</div>` : "";
    for (const c of r.cuentas) {
      h += `<div class="cuenta"><h3>${esc(c.cuenta)}</h3>`;
      h += c.items.length ? c.items.map((i) => `<div class="mail ${i.urgente ? "urg" : ""}">
          <div class="de">${esc(i.de)} <span class="as">· ${esc(i.fecha)}</span></div>
          <div class="as">${esc(i.asunto)}</div>
          <div>${esc(i.resumen)}</div>
          ${i.accion ? `<div class="acc">→ ${esc(i.accion)}</div>` : ""}</div>`).join("")
        : '<p class="vacio">Nada nuevo.</p>';
      h += "</div>";
    }
    const yaEstan = new Set(estado.tareas.map((t) => t.titulo.toLowerCase()));
    const sug = (r.tareas_sugeridas || []).filter((t) => !yaEstan.has(t.titulo.toLowerCase()));
    if (sug.length) {
      h += `<div class="cuenta"><h3>Tareas que salen de los correos</h3>` +
        sug.map((t, i) => `<div class="sug"><button data-sug="${i}">+ Tarea</button><span>${esc(t.titulo)}${t.cliente ? ` <span class="as">· ${esc(t.cliente)}</span>` : ""}</span></div>`).join("") + "</div>";
    }
    $("#resumen").innerHTML = h;
    $$("[data-sug]", $("#resumen")).forEach((b) => b.addEventListener("click", async () => {
      const t = sug[+b.dataset.sug];
      b.disabled = true;
      await api("/tareas", { body: t });
      refrescar();
    }));
  }

  // ── Hilos de órdenes ────────────────────────────────────────────────────
  const ESTADOS = { pendiente: "En cola", en_curso: "Trabajando", respondido: "Listo", error: "Error" };
  const RAPIDOS = {
    editor: ["Súbelo a SwissTransfer y pásame el enlace", "Exporta el final en 4K", "Hazme otra preview"],
    contrato: ["Pásamelo en PDF", "Prepárame el email de respuesta"],
    propuesta: ["Pásame el enlace para el cliente"],
    correo: ["Déjame un borrador de respuesta"],
  };
  // Solo se repinta el hilo que ha cambiado (así no se cortan los vídeos ni lo que escribes)
  const firmas = {};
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
        // el más reciente arriba
        if (prev ? prev.nextElementSibling !== el : cont.firstElementChild !== el) {
          prev ? prev.after(el) : cont.prepend(el);
        }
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
        <div class="reply"><textarea rows="1" data-id="${o.id}" placeholder="Responder…"></textarea>
          <button type="button" class="mic" data-mic="${o.id}" title="Dictar"><svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2Z"/></svg><span></span></button>
          <button class="send" data-responder="${o.id}">Enviar</button></div>
      </div></div>`;
  }
  function archivos(lista) {
    if (!lista || !lista.length) return "";
    return `<div class="files">${lista.map((a) => {
      if (!a.url) return `<span class="file">📎 ${esc(a.nombre)}</span>`;
      const u = esc(a.url);
      if (/\.(mp4|mov|webm|m4v)$/i.test(a.nombre)) return `<video src="${u}" controls playsinline preload="metadata"></video><a class="file" href="${u}" target="_blank" rel="noopener">⬇ ${esc(a.nombre)}</a>`;
      if (/\.(jpe?g|png|webp|gif)$/i.test(a.nombre)) return `<a href="${u}" target="_blank" rel="noopener"><img src="${u}" alt="${esc(a.nombre)}" loading="lazy"></a>`;
      return `<a class="file" href="${u}" target="_blank" rel="noopener">📄 ${esc(a.nombre)}</a>`;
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
  document.addEventListener("click", async (e) => {
    const t = e.target.closest("[data-toggle]");
    if (t) {
      const id = t.dataset.toggle;
      abiertos.has(id) ? abiertos.delete(id) : abiertos.add(id); guardarAbiertos();
      t.closest(".th").classList.toggle("cerrado", !abiertos.has(id));
      return;
    }
    const r = e.target.closest("[data-responder]");
    if (r) { const ta = $(`.reply textarea[data-id="${r.dataset.responder}"]`); r.disabled = true; await responder(r.dataset.responder, ta.value); return; }
    const q = e.target.closest("[data-rapido]");
    if (q) { q.disabled = true; await responder(q.dataset.rapido, q.textContent); return; }
    const m = e.target.closest("[data-mic]");
    if (m) { dictar(m, $(`.reply textarea[data-id="${m.dataset.mic}"]`)); return; }
    const a = e.target.closest("[data-archivar]");
    if (a) { await api("/ordenes/" + a.dataset.archivar + "/archivar", { method: "POST", body: {} }); refrescar(); }
  });
  document.addEventListener("keydown", (e) => {
    if (e.target.matches(".reply textarea") && e.key === "Enter" && !e.shiftKey && !e.isComposing && window.innerWidth > 700) {
      e.preventDefault(); responder(e.target.dataset.id, e.target.value);
    }
  });
  const guardarAbiertos = () => sessionStorage.setItem("panel_abiertos", JSON.stringify([...abiertos]));

  // ── Estado del agente (el PC) ───────────────────────────────────────────
  function pintarAgente() {
    const el = $("#agente"), l = estado.latido;
    const seg = l ? (Date.now() - Date.parse(l.ts)) / 1000 : Infinity;
    const trabajando = estado.ordenes.filter((o) => o.estado === "en_curso");
    el.className = "agente " + (seg > 120 ? "off" : trabajando.length ? "busy" : "on");
    $(".txt", el).textContent = seg > 120
      ? "PC desconectado" + (l ? " · último contacto " + hace(l.ts) : "")
      : trabajando.length ? "PC trabajando: " + trabajando.map((o) => o.titulo).join(" · ") : "PC conectado";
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
  function hora(ts) { const d = new Date(ts); return d.toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); }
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
    } catch (e) { if (e.message !== "sesión") $(".txt", $("#agente")).textContent = "Sin conexión con la web…"; }
  }
  function arrancar() {
    $("#login").hidden = true; $("#app").hidden = false;
    refrescar();
    clearInterval(timer);
    timer = setInterval(() => { if (!document.hidden) refrescar(); }, 6000);
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && token) refrescar(); });
  token ? arrancar() : salir();
})();
