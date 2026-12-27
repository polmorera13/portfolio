/* Negocio · CRM de Pol (polmorera.es/panel/negocio)
   Habla con api.polmorera.es (/api/negocio/*). Sesión en sessionStorage (se borra al cerrar
   el navegador) y caduca a las 12 h. Los PDF se piden con la sesión y se abren como blob. */
(() => {
  "use strict";
  const LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname);
  const API = LOCAL ? (new URLSearchParams(location.search).get("api") || "http://localhost:8799") : "https://api.polmorera.es";
  const KEY = "pol-negocio-token";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const eur = (n, d = 0) => (Number(n) || 0).toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d }) + " €";
  const eur2 = (n) => eur(n, 2);
  const MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
  const hoy = () => new Date().toISOString().slice(0, 10);
  const fdate = (s) => { if (!s) return ""; const [y, m, d] = s.split("-"); return `${d}/${m}/${y}`; };
  const dias = (a, b = hoy()) => Math.round((new Date(a) - new Date(b)) / 864e5);

  // ── Iconos (trazo, 24×24) ─────────────────────────────────────────────────
  const IC = {
    home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5 10v10h14V10"/>',
    kanban: '<rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="10" rx="1.5"/><rect x="17" y="4" width="4" height="13" rx="1.5"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18.5 14.8c1.6.8 2.7 2.5 3 5.2"/>',
    invoice: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 12h6M9 16h6"/>',
    receipt: '<path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
    contract: '<path d="M7 3h10v18H7z"/><path d="M10 8h4M10 12h4M10 16l1.5 1.5L14 15"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 8-8M16 7l3 3"/>',
    shield: '<path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.2 7.5 9.5 4.3-1.3 7.5-4.9 7.5-9.5V6z"/><path d="m9 12 2 2 4-4"/>',
    out: '<path d="M14 4h5v16h-5"/><path d="M10 8l-4 4 4 4M6 12h10"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    alert: '<path d="M12 4 2.8 20h18.4z"/><path d="M12 10v4M12 17v.5"/>',
    file: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4"/>',
    euro: '<path d="M17 6.5A6.5 6.5 0 1 0 17 17.5"/><path d="M4 10.5h9M4 13.5h9"/>',
  };
  const ic = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${IC[n] || ""}</svg>`;
  const pintaIconos = (r = document) => $$("i[data-i]", r).forEach((e) => { if (!e.firstChild) e.innerHTML = ic(e.dataset.i); });

  // ── API ───────────────────────────────────────────────────────────────────
  let token = sessionStorage.getItem(KEY);
  async function api(ruta, opts = {}) {
    const headers = { Authorization: "Bearer " + token };
    let body = opts.body;
    if (body && !(body instanceof FormData)) { headers["Content-Type"] = "application/json"; body = JSON.stringify(body); }
    const r = await fetch(API + ruta, { method: opts.method || (body ? "POST" : "GET"), headers, body });
    if (r.status === 401) { salir("La sesión ha caducado. Vuelve a entrar."); throw new Error("401"); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "Error " + r.status);
    return j;
  }
  function toast(t) { const e = $("#toast"); e.textContent = t; e.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (e.hidden = true), 2600); }

  // ── Estado ────────────────────────────────────────────────────────────────
  let D = { clientes: [], proyectos: [], facturas: [], gastos: [], contratos: [], docs: {} };
  let vista = "inicio";
  let anio = new Date().getFullYear();
  const filtros = { facturas: { q: "", estado: "todas" }, gastos: { q: "" } };
  const cli = (id) => D.clientes.find((c) => c.id === id);
  const cliNombre = (id) => cli(id)?.nombre || "—";
  const anioDe = (s) => Number(String(s || "").slice(0, 4));
  const gastoNeto = (g) => (Number(g.total) || 0) / (1 + (Number(g.iva_pct) || 0) / 100);
  const gastoIva = (g) => (Number(g.total) || 0) - gastoNeto(g);
  const COLORES = ["#2D6FB8", "#3DBE84", "#9B8AFB", "#E07A5F", "#F2B449", "#26A5A5", "#D16BA5", "#5C7AEA"];
  const colorDe = (c) => c?.color || COLORES[[...String(c?.nombre || "")].reduce((a, ch) => a + ch.charCodeAt(0), 0) % COLORES.length];
  const iniciales = (n) => String(n || "?").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase();

  const ESTADOS = [
    ["propuesta", "Propuesta", "#7F95AB"], ["confirmado", "Confirmado", "#7A62D9"], ["produccion", "En producción", "#D9940F"],
    ["entregado", "Entregado", "#4A90D9"], ["facturado", "Facturado", "#26A5A5"], ["cobrado", "Cobrado", "#3DBE84"],
  ];

  // ── Login ─────────────────────────────────────────────────────────────────
  function salir(msg) {
    token = null; sessionStorage.removeItem(KEY);
    $("#app").hidden = true; $("#login").hidden = false;
    $("#loginErr").textContent = msg || "";
    $("#pass").value = ""; $("#codigo").value = "";
  }
  $("#loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = e.submitter; btn.disabled = true; $("#loginErr").textContent = "";
    try {
      const r = await fetch(API + "/api/negocio/login", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: $("#pass").value, codigo: $("#codigo").value.trim() }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "No se ha podido entrar.");
      token = j.token; sessionStorage.setItem(KEY, token);
      $("#pass").value = ""; $("#codigo").value = "";
      await arrancar();
    } catch (err) { $("#loginErr").textContent = err.message; }
    finally { btn.disabled = false; }
  });
  $("#codigo").addEventListener("input", (e) => { e.target.value = e.target.value.replace(/\D/g, "").slice(0, 6); });
  $("#salir").addEventListener("click", () => salir());

  async function cargar() { D = await api("/api/negocio/datos"); }
  async function arrancar() {
    try { await cargar(); } catch { return; }
    $("#login").hidden = true; $("#app").hidden = false;
    const anios = new Set([new Date().getFullYear(), ...D.facturas.map((f) => anioDe(f.fecha)), ...D.gastos.map((g) => anioDe(g.fecha))].filter(Boolean));
    $("#anio").innerHTML = [...anios].sort((a, b) => b - a).map((y) => `<option ${y === anio ? "selected" : ""}>${y}</option>`).join("");
    pinta();
  }

  // ── Navegación ────────────────────────────────────────────────────────────
  const TITULOS = { inicio: "Inicio", proyectos: "Proyectos", clientes: "Clientes", facturas: "Facturas emitidas", gastos: "Gastos", contratos: "Contratos y derechos" };
  const NUEVO = { inicio: ["generar", "Nueva factura"], proyectos: ["proyectos", "Nuevo proyecto"], clientes: ["clientes", "Nuevo cliente"], facturas: ["generar", "Nueva factura"], gastos: ["gastos", "Nuevo gasto"], contratos: ["contratos", "Nuevo contrato"] };
  $("#nav").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-v]"); if (!b) return;
    vista = b.dataset.v; $$("#nav button").forEach((x) => x.classList.toggle("on", x === b)); pinta(); window.scrollTo(0, 0);
  });
  $("#anio").addEventListener("change", (e) => { anio = Number(e.target.value); pinta(); });
  $("#nuevo").addEventListener("click", () => (NUEVO[vista][0] === "generar" ? abrirGenerar() : abrirFicha(NUEVO[vista][0])));
  function pinta() {
    $("#vTitulo").textContent = TITULOS[vista];
    $("#nuevoTxt").textContent = NUEVO[vista][1];
    $("#anio").hidden = ["proyectos", "clientes", "contratos"].includes(vista);
    const V = { inicio: vInicio, proyectos: vProyectos, clientes: vClientes, facturas: vFacturas, gastos: vGastos, contratos: vContratos };
    $("#vista").innerHTML = V[vista]();
    pintaIconos($("#vista"));
    enganchar();
  }

  // ── Cálculos ──────────────────────────────────────────────────────────────
  // Las facturas anuladas o sustituidas se ven en la lista, pero no suman en ningún total
  const cuenta = (f) => !f.no_suma;
  function porMes(y) {
    const m = Array.from({ length: 12 }, () => ({ base: 0, iva: 0, irpf: 0, gastos: 0, ivaSop: 0, cobrado: 0 }));
    for (const f of D.facturas) if (cuenta(f) && anioDe(f.fecha) === y) {
      const i = Number(f.fecha.slice(5, 7)) - 1; if (!(i >= 0 && i <= 11)) continue;
      m[i].base += +f.base || 0; m[i].iva += +f.iva || 0; m[i].irpf += +f.irpf || 0;
      if (f.cobrada) m[i].cobrado += +f.total || 0;
    }
    for (const g of D.gastos) if (anioDe(g.fecha) === y) {
      const i = Number(g.fecha.slice(5, 7)) - 1; if (!(i >= 0 && i <= 11)) continue;
      m[i].gastos += gastoNeto(g); m[i].ivaSop += gastoIva(g);
    }
    return m;
  }
  const suma = (arr, k) => arr.reduce((a, x) => a + (x[k] || 0), 0);
  const pendientes = () => D.facturas.filter((f) => cuenta(f) && !f.cobrada && !f.rectificativa).sort((a, b) => a.fecha.localeCompare(b.fecha));

  // ── Inicio ────────────────────────────────────────────────────────────────
  let modoChart = "mes";
  function vInicio() {
    const m = porMes(anio), mp = porMes(anio - 1);
    const mesHasta = anio === new Date().getFullYear() ? new Date().getMonth() + 1 : 12;
    const fact = suma(m, "base"), factPrev = suma(mp.slice(0, mesHasta), "base");
    const gas = suma(m, "gastos"), neto = fact - gas;
    const pend = pendientes(); const pendTot = pend.reduce((a, f) => a + (+f.total || 0), 0);
    const q = Math.floor((anio === new Date().getFullYear() ? new Date().getMonth() : 11) / 3);
    const mq = m.slice(q * 3, q * 3 + 3);
    const ivaQ = suma(mq, "iva") - suma(mq, "ivaSop");
    const delta = factPrev ? ((fact - factPrev) / factPrev) * 100 : null;
    const nFact = D.facturas.filter((f) => cuenta(f) && anioDe(f.fecha) === anio).length;
    return `
    <div class="kpis">
      <div class="kpi k-fact"><span class="k">Facturado ${anio}</span><span class="v num">${eur(fact)}</span>
        <span class="d">${delta === null ? `${nFact} facturas` : `<b class="${delta >= 0 ? "up" : "dn"}">${delta >= 0 ? "▲" : "▼"} ${Math.abs(delta).toFixed(0)} %</b> vs. ${anio - 1} a la misma fecha`}</span></div>
      <div class="kpi k-gast"><span class="k">Gastos ${anio} (sin IVA)</span><span class="v num">${eur(gas)}</span><span class="d">${D.gastos.filter((g) => anioDe(g.fecha) === anio).length} gastos</span></div>
      <div class="kpi k-bene"><span class="k">Beneficio ${anio}</span><span class="v num">${eur(neto)}</span><span class="d">facturado − gastos, antes de IRPF</span></div>
      <div class="kpi k-pend"><span class="k">Pendiente de cobro</span><span class="v num">${eur(pendTot)}</span><span class="d">${pend.length} factura${pend.length === 1 ? "" : "s"}</span></div>
      <div class="kpi k-iva"><span class="k">IVA a pagar · ${q + 1}T ${anio}</span><span class="v num">${eur(ivaQ)}</span><span class="d">repercutido − soportado (orientativo)</span></div>
    </div>
    <div class="g2 mitad">
      <div class="card"><h3>Por mes <span class="seg" id="segChart"><button data-m="mes" class="${modoChart === "mes" ? "on" : ""}">Mes</button><button data-m="comp" class="${modoChart === "comp" ? "on" : ""}">vs. ${anio - 1}</button></span></h3>
        <div class="chart-wrap" id="chartWrap"></div>
        <div class="legend">${modoChart === "mes"
          ? `<span style="--c:#3B82D0">Facturado</span><span style="--c:#E8857B">Gastos</span><span style="--c:#1E9E63">Beneficio</span>`
          : `<span style="--c:#3B82D0">${anio}</span><span style="--c:#BFD0E1">${anio - 1}</span>`}</div>
      </div>
      <div class="card"><h3>Mejores clientes <small>${anio}</small></h3><div class="rank">${ranking()}</div></div>
    </div>
    <div class="card"><h3>Requiere tu atención</h3><div class="alist">${atencion()}</div></div>`;
  }
  // Se dibuja al tamaño real del hueco: así es bajita y el texto no crece con la pantalla
  function chartMeses(m, mp, W, H) {
    const L = 34, B = 20, T = 6, cw = (W - L - 8) / 12;
    const vals = modoChart === "mes" ? m.flatMap((x) => [x.base, x.gastos]) : [...m.map((x) => x.base), ...mp.map((x) => x.base)];
    const max = Math.max(500, ...vals) * 1.12;
    const step = [250, 500, 1000, 2000, 2500, 5000, 10000].find((s) => max / s <= 3.5) || 20000;
    const y = (v) => T + (H - T - B) * (1 - v / max);
    let g = `<g class="grid">`;
    for (let v = 0; v <= max; v += step) g += `<line x1="${L}" x2="${W - 4}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${v >= 1000 ? v / 1000 + "k" : v}</text>`;
    g += `</g>`;
    let bars = "", pts = [], hits = "";
    m.forEach((x, i) => {
      const cx = L + i * cw + cw / 2, bw = Math.min(11, cw / 3.2);
      if (modoChart === "mes") {
        bars += `<rect class="bar-i" x="${cx - bw - 1}" y="${y(x.base)}" width="${bw}" height="${Math.max(0, y(0) - y(x.base))}" rx="2"/>`;
        bars += `<rect class="bar-g" x="${cx + 1}" y="${y(x.gastos)}" width="${bw}" height="${Math.max(0, y(0) - y(x.gastos))}" rx="2"/>`;
        pts.push([cx, y(Math.max(0, x.base - x.gastos))]);
      } else {
        bars += `<rect class="bar-p" x="${cx - bw - 1}" y="${y(mp[i].base)}" width="${bw}" height="${Math.max(0, y(0) - y(mp[i].base))}" rx="2"/>`;
        bars += `<rect class="bar-i" x="${cx + 1}" y="${y(x.base)}" width="${bw}" height="${Math.max(0, y(0) - y(x.base))}" rx="2"/>`;
      }
      bars += `<text x="${cx}" y="${H - 5}" text-anchor="middle">${cw < 30 ? MESES[i][0] : MESES[i]}</text>`;
      hits += `<rect class="hit" data-i="${i}" x="${L + i * cw}" y="${T}" width="${cw}" height="${H - T - B}"/>`;
    });
    const ln = pts.length ? `<polyline class="ln" points="${pts.map((p) => p.join(",")).join(" ")}"/>${pts.map(([a, b]) => `<circle class="pt" cx="${a}" cy="${b}" r="2.2"/>`).join("")}` : "";
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" style="height:${H}px" role="img" aria-label="Gráfica mensual">${g}${bars}${ln}${hits}</svg><div class="tip" id="tip" hidden></div>`;
  }
  function atencion() {
    const out = [];
    for (const f of pendientes()) {
      const d = -dias(f.fecha);
      out.push({ cls: d > 45 ? "red" : "", icon: "clock", t: `${f.numero ? "Factura " + f.numero : "Factura"} · ${esc(cliNombre(f.cliente))}`, s: `Sin cobrar desde hace ${d} días`, r: eur2(f.total), go: ["facturas", f.id], cobro: f.id });
    }
    for (const k of D.contratos) if (k.derechos_hasta) {
      const d = dias(k.derechos_hasta);
      if (d >= -15 && d <= 60) out.push({ cls: d < 0 ? "red" : "", icon: "alert", t: `Derechos · ${esc(cliNombre(k.cliente))}`, s: d < 0 ? `Caducaron hace ${-d} días` : `Caducan en ${d} días (${fdate(k.derechos_hasta)})`, r: "", go: ["contratos", k.id] });
    }
    for (const p of D.proyectos) if (p.estado === "entregado" && !p.factura)
      out.push({ cls: "blue", icon: "euro", t: `Sin facturar · ${esc(p.titulo)}`, s: esc(cliNombre(p.cliente)), r: p.importe ? eur(p.importe) : "", go: ["proyectos", p.id] });
    if (!out.length) return `<div class="vacio">Todo al día ✨</div>`;
    return out.slice(0, 12).map((a) => `<div class="aitem ${a.cls}" data-go="${a.go.join(":")}"><span class="ic">${ic(a.icon)}</span><span class="t"><b>${a.t}</b><span>${a.s}</span></span><span class="r num">${a.r}</span>${a.cobro ? `<button class="btn-cob" data-cobro="${a.cobro}">Marcar cobrada</button>` : ""}</div>`).join("");
  }
  function ranking() {
    const tot = {};
    for (const f of D.facturas) if (cuenta(f) && anioDe(f.fecha) === anio) {
      const c = cli(f.cliente); const k = c?.padre && cli(c.padre) ? c.padre : f.cliente || "?";
      tot[k] = (tot[k] || 0) + (+f.base || 0);
    }
    const arr = Object.entries(tot).sort((a, b) => b[1] - a[1]).slice(0, 5);
    if (!arr.length) return `<div class="vacio">Aún no hay facturas en ${anio}</div>`;
    const max = arr[0][1];
    return arr.map(([id, v]) => `<div class="row" data-cli="${esc(id)}"><span>${esc(cliNombre(id))}</span><b class="num">${eur(v)}</b><div class="bar"><i style="width:${(v / max) * 100}%"></i></div></div>`).join("");
  }

  // ── Proyectos (tablero) ───────────────────────────────────────────────────
  function vProyectos() {
    return `<div class="kanban">${ESTADOS.map(([k, n, c]) => {
      const ps = D.proyectos.filter((p) => (p.estado || "propuesta") === k);
      const tot = ps.reduce((a, p) => a + (+p.importe || 0), 0);
      return `<div class="col" data-estado="${k}"><div class="col-h"><span class="c" style="--c:${c}">${n} · ${ps.length}</span><small class="num">${tot ? eur(tot) : ""}</small></div>
        ${ps.map((p) => `<div class="pcard" draggable="true" data-id="${p.id}">
          <span class="cl"><span class="av" style="--c:${colorDe(cli(p.cliente))};width:20px;height:20px;border-radius:6px;font-size:9px">${iniciales(cliNombre(p.cliente))}</span>${esc(cliNombre(p.cliente))}${p.marca ? " · " + esc(p.marca) : ""}</span>
          <b>${esc(p.titulo)}</b>
          <span class="ft"><span>${p.entrega ? "Entrega " + fdate(p.entrega) : ""}</span><span class="imp num">${p.importe ? eur(p.importe) : ""}</span></span></div>`).join("") || `<div class="vacio" style="padding:10px;font-size:12.5px">Arrastra aquí</div>`}
      </div>`;
    }).join("")}</div>`;
  }

  // ── Clientes ──────────────────────────────────────────────────────────────
  function vClientes() {
    const top = D.clientes.filter((c) => !c.padre || !cli(c.padre)).sort((a, b) => totalCliente(b.id) - totalCliente(a.id));
    if (!top.length) return `<div class="vacio">Aún no hay clientes. Pulsa «Nuevo cliente».</div>`;
    return `<div class="cgrid">${top.map((c) => {
      const hijos = D.clientes.filter((h) => h.padre === c.id);
      const nF = D.facturas.filter((f) => f.cliente === c.id || hijos.some((h) => h.id === f.cliente)).length;
      return `<div class="ccard" data-cli="${c.id}"><div class="hd"><span class="av" style="--c:${colorDe(c)}">${iniciales(c.nombre)}</span><span class="nm"><b>${esc(c.nombre)}</b><span>${{ agencia: "Agencia", marca: "Marca", directo: "Cliente directo" }[c.tipo] || "Cliente"}${c.pais && c.pais !== "España" ? " · " + esc(c.pais) : ""}</span></span></div>
        ${hijos.length ? `<div class="chips">${hijos.map((h) => `<span class="chip">${esc(h.nombre)}</span>`).join("")}</div>` : ""}
        <div class="st"><span>Total facturado <b class="num">${eur(totalCliente(c.id))}</b></span><span>${nF} fact.</span></div></div>`;
    }).join("")}</div>`;
  }
  function totalCliente(id, y) {
    const ids = [id, ...D.clientes.filter((h) => h.padre === id).map((h) => h.id)];
    return D.facturas.filter((f) => cuenta(f) && ids.includes(f.cliente) && (!y || anioDe(f.fecha) === y)).reduce((a, f) => a + (+f.base || 0), 0);
  }

  // ── Facturas ──────────────────────────────────────────────────────────────
  function interruptor(f) {
    if (!cuenta(f) || f.rectificativa) return `<span class="pill mut" title="${esc(f.nota || "")}">${cuenta(f) ? "Rectif." : "Anulada"}</span>`;
    const tarde = !f.cobrada && -dias(f.fecha) > 45;
    return `<button class="sw ${f.cobrada ? "on" : tarde ? "tarde" : ""}" role="switch" aria-checked="${!!f.cobrada}" aria-label="Factura ${esc(f.numero)} cobrada" data-cobro="${f.id}"><i></i><span>${f.cobrada ? "Sí" : "No"}</span></button>`;
  }
  function vFacturas() {
    const F = filtros.facturas, q = F.q.toLowerCase();
    const lista = D.facturas.filter((f) => anioDe(f.fecha) === anio)
      .filter((f) => F.estado === "todas" || (cuenta(f) && !f.rectificativa && (F.estado === "pend" ? !f.cobrada : f.cobrada)))
      .filter((f) => !q || [f.numero, cliNombre(f.cliente), f.etiqueta, f.concepto, f.referencia].join(" ").toLowerCase().includes(q))
      .sort((a, b) => b.fecha.localeCompare(a.fecha) || String(b.numero).localeCompare(String(a.numero)));
    const t = (k) => lista.filter(cuenta).reduce((a, f) => a + (+f[k] || 0), 0);
    return `<div class="filtros"><input class="inp" id="fq" placeholder="Buscar cliente, número, concepto…" value="${esc(F.q)}">
      <span class="seg" id="fEstado">${[["todas", "Todas"], ["pend", "Pendientes"], ["cob", "Cobradas"]].map(([k, n]) => `<button data-e="${k}" class="${F.estado === k ? "on" : ""}">${n}</button>`).join("")}</span></div>
    <div class="tw"><table class="tabla"><thead><tr><th>Cobrada</th><th>Nº</th><th>Fecha</th><th>Cliente</th><th>Concepto</th><th class="r">Base</th><th class="r">Total</th><th></th></tr></thead><tbody>
    ${lista.map((f) => `<tr class="clic${cuenta(f) ? "" : " nosuma"}" data-col="facturas" data-id="${f.id}"><td class="cob">${interruptor(f)}</td><td class="num"><b>${esc(f.numero)}</b></td><td class="num" title="${fdate(f.fecha)}">${fdate(f.fecha).slice(0, 5)}</td>
      <td class="cl" title="${esc(cliNombre(f.cliente))}">${esc(f.etiqueta || cliNombre(f.cliente))}${f.etiqueta && f.etiqueta !== cliNombre(f.cliente) ? `<div class="sub">${esc(cliNombre(f.cliente))}</div>` : ""}</td><td class="conc" title="${esc(f.concepto || "")}">${esc(f.concepto || "")}</td>
      <td class="r num">${eur2(f.base)}</td><td class="r num">${eur2(f.total)}</td>
      <td>${f.doc ? `<button class="docb" data-doc="${f.doc}">${ic("file")}PDF</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="8"><div class="vacio">No hay facturas con estos filtros</div></td></tr>`}
    </tbody>${lista.length ? `<tfoot><tr><td colspan="5">${lista.length} facturas</td><td class="r num">${eur2(t("base"))}</td><td class="r num">${eur2(t("total"))}</td><td></td></tr></tfoot>` : ""}</table></div>`;
  }

  // ── Gastos ────────────────────────────────────────────────────────────────
  function vGastos() {
    const q = filtros.gastos.q.toLowerCase();
    const lista = D.gastos.filter((g) => anioDe(g.fecha) === anio).filter((g) => !q || [g.proveedor, g.concepto, g.categoria].join(" ").toLowerCase().includes(q)).sort((a, b) => b.fecha.localeCompare(a.fecha));
    const cats = {}; lista.forEach((g) => (cats[g.categoria || "Otros"] = (cats[g.categoria || "Otros"] || 0) + gastoNeto(g)));
    const catArr = Object.entries(cats).sort((a, b) => b[1] - a[1]); const maxC = catArr[0]?.[1] || 1;
    return `<div class="g2"><div style="display:grid;gap:14px;align-content:start">
      <div class="filtros"><input class="inp" id="gq" placeholder="Buscar proveedor o concepto…" value="${esc(filtros.gastos.q)}"></div>
      <div class="tw"><table class="tabla"><thead><tr><th>Fecha</th><th>Proveedor</th><th>Categoría</th><th class="r">Total</th><th class="r">IVA</th><th></th></tr></thead><tbody>
      ${lista.map((g) => `<tr class="clic" data-col="gastos" data-id="${g.id}"><td class="num">${fdate(g.fecha)}</td><td><b>${esc(g.proveedor)}</b>${g.concepto ? `<div class="sub">${esc(g.concepto)}</div>` : ""}</td><td>${esc(g.categoria || "")}</td>
        <td class="r num">${eur2(g.total)}</td><td class="r num sub">${g.iva_pct || 0} %</td><td>${g.doc ? `<button class="docb" data-doc="${g.doc}">${ic("file")}PDF</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="6"><div class="vacio">Sin gastos en ${anio}</div></td></tr>`}
      </tbody>${lista.length ? `<tfoot><tr><td colspan="3">${lista.length} gastos</td><td class="r num">${eur2(lista.reduce((a, g) => a + (+g.total || 0), 0))}</td><td colspan="2"></td></tr></tfoot>` : ""}</table></div></div>
      <div class="card"><h3>Por categoría <small>sin IVA</small></h3><div class="rank">${catArr.map(([k, v]) => `<div class="row"><span>${esc(k)}</span><b class="num">${eur(v)}</b><div class="bar"><i style="width:${(v / maxC) * 100}%"></i></div></div>`).join("") || `<div class="vacio">—</div>`}</div></div></div>`;
  }

  // ── Contratos y derechos ──────────────────────────────────────────────────
  function vContratos() {
    const lista = [...D.contratos].sort((a, b) => String(a.derechos_hasta || "9999").localeCompare(String(b.derechos_hasta || "9999")));
    if (!lista.length) return `<div class="vacio">Aún no hay contratos. Pulsa «Nuevo contrato».</div>`;
    return `<div class="klist">${lista.map((k) => {
      let tl = "";
      if (k.derechos_desde && k.derechos_hasta) {
        const tot = dias(k.derechos_hasta, k.derechos_desde) || 1, pas = Math.min(tot, Math.max(0, -dias(k.derechos_desde)));
        const quedan = dias(k.derechos_hasta), cls = quedan < 0 ? "bad" : quedan <= 60 ? "warn" : "";
        tl = `<div class="tl"><div class="bar"><i class="${cls}" style="width:${(pas / tot) * 100}%"></i></div><div class="lb"><span>${fdate(k.derechos_desde)}</span><span>${quedan < 0 ? "Caducados" : quedan + " días restantes"}</span><span>${fdate(k.derechos_hasta)}</span></div></div>`;
      }
      const quedan = k.derechos_hasta ? dias(k.derechos_hasta) : null;
      return `<div class="kc" data-col="contratos" data-id="${k.id}"><div><b>${esc(k.titulo || "Contrato")}</b><div class="meta">${esc(cliNombre(k.cliente))}${k.fecha ? " · firmado " + fdate(k.fecha) : ""}${k.canales ? " · " + esc(k.canales) : ""}</div></div>
        <div style="display:flex;gap:8px;align-items:start">${quedan === null ? `<span class="pill mut">Sin fecha</span>` : `<span class="pill ${quedan < 0 ? "bad" : quedan <= 60 ? "warn" : "ok"}">${quedan < 0 ? "Caducado" : "Vigente"}</span>`}${k.doc ? `<button class="docb" data-doc="${k.doc}">${ic("file")}PDF</button>` : ""}</div>${tl}</div>`;
    }).join("")}</div>`;
  }

  // ── Eventos de cada vista ─────────────────────────────────────────────────
  function enganchar() {
    const V = $("#vista");
    V.querySelectorAll("[data-go]").forEach((e) => e.addEventListener("click", () => { const [col, id] = e.dataset.go.split(":"); abrirFicha(col, id); }));
    V.querySelectorAll("[data-cli]").forEach((e) => e.addEventListener("click", () => fichaCliente(e.dataset.cli)));
    V.querySelectorAll("tr.clic,.kc").forEach((e) => e.addEventListener("click", (ev) => { if (ev.target.closest("button")) return; abrirFicha(e.dataset.col, e.dataset.id); }));
    V.querySelectorAll("[data-doc]").forEach((b) => b.addEventListener("click", (ev) => { ev.stopPropagation(); verDoc(b.dataset.doc); }));
    V.querySelectorAll("[data-cobro]").forEach((b) => b.addEventListener("click", async (ev) => {
      ev.stopPropagation();
      const f = D.facturas.find((x) => x.id === b.dataset.cobro); const cobrada = !f.cobrada;
      b.disabled = true;
      try {
        Object.assign(f, await api(`/api/negocio/facturas/${f.id}`, { method: "PUT", body: { cobrada, fecha_cobro: cobrada ? hoy() : "" } }));
        toast(`Factura ${f.numero}: ${cobrada ? "cobrada" : "pendiente"}`);
      } catch (e) { toast("No se ha guardado: " + e.message); }
      const y = window.scrollY, tw = $(".tw")?.scrollLeft || 0; pinta(); window.scrollTo(0, y); if ($(".tw")) $(".tw").scrollLeft = tw;
    }));
    const fq = $("#fq"); if (fq) { fq.addEventListener("input", () => { filtros.facturas.q = fq.value; const pos = fq.selectionStart; pinta(); const n = $("#fq"); n.focus(); n.setSelectionRange(pos, pos); }); }
    const gq = $("#gq"); if (gq) { gq.addEventListener("input", () => { filtros.gastos.q = gq.value; const pos = gq.selectionStart; pinta(); const n = $("#gq"); n.focus(); n.setSelectionRange(pos, pos); }); }
    $("#fEstado")?.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { filtros.facturas.estado = b.dataset.e; pinta(); } });
    $("#segChart")?.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { modoChart = b.dataset.m; pinta(); } });
    // Tooltip de la gráfica
    const wrap = $("#chartWrap");
    if (wrap) {
      const m = porMes(anio), mp = porMes(anio - 1);
      wrap.innerHTML = chartMeses(m, mp, Math.max(260, wrap.clientWidth), innerWidth < 900 ? 130 : 150);
      const tip = $("#tip");
      wrap.querySelectorAll(".hit").forEach((h) => {
        h.addEventListener("mouseenter", () => {
          const i = +h.dataset.i, x = m[i];
          tip.innerHTML = modoChart === "mes"
            ? `<b>${MESES[i]} ${anio}</b>Facturado ${eur(x.base)}<br>Gastos ${eur(x.gastos)}<br>Beneficio ${eur(x.base - x.gastos)}`
            : `<b>${MESES[i]}</b>${anio}: ${eur(x.base)}<br>${anio - 1}: ${eur(mp[i].base)}`;
          const r = h.getBoundingClientRect(), w = wrap.getBoundingClientRect();
          tip.style.left = r.left - w.left + r.width / 2 + "px"; tip.style.top = "40px"; tip.hidden = false;
        });
        h.addEventListener("mouseleave", () => (tip.hidden = true));
      });
    }
    // Arrastrar proyectos entre columnas
    V.querySelectorAll(".pcard").forEach((c) => {
      c.addEventListener("dragstart", (e) => { e.dataTransfer.setData("text/plain", c.dataset.id); c.classList.add("drag"); });
      c.addEventListener("dragend", () => c.classList.remove("drag"));
      c.addEventListener("click", () => abrirFicha("proyectos", c.dataset.id));
    });
    V.querySelectorAll(".col").forEach((col) => {
      col.addEventListener("dragover", (e) => { e.preventDefault(); col.classList.add("over"); });
      col.addEventListener("dragleave", () => col.classList.remove("over"));
      col.addEventListener("drop", async (e) => {
        e.preventDefault(); col.classList.remove("over");
        const p = D.proyectos.find((x) => x.id === e.dataTransfer.getData("text/plain")); if (!p || p.estado === col.dataset.estado) return;
        p.estado = col.dataset.estado; pinta();
        try { Object.assign(p, await api(`/api/negocio/proyectos/${p.id}`, { method: "PUT", body: { estado: p.estado } })); } catch (err) { toast(err.message); }
      });
    });
  }

  // ── Documentos (se piden con la sesión, nunca con un enlace público) ──────
  async function verDoc(id) {
    const w = window.open("about:blank");
    try {
      const r = await fetch(`${API}/api/negocio-docs/${id}`, { headers: { Authorization: "Bearer " + token } });
      if (!r.ok) throw new Error("No se ha podido abrir el documento");
      const url = URL.createObjectURL(await r.blob());
      if (w) w.location = url; else location.href = url;
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e) { if (w) w.close(); toast(e.message); }
  }

  // ── Fichas (crear / editar) ───────────────────────────────────────────────
  const opcClientes = (sel, soloTop) => `<option value="">—</option>` + [...D.clientes].filter((c) => !soloTop || !c.padre).sort((a, b) => a.nombre.localeCompare(b.nombre)).map((c) => `<option value="${c.id}" ${c.id === sel ? "selected" : ""}>${esc(c.nombre)}${c.padre && cli(c.padre) ? " (" + esc(cli(c.padre).nombre) + ")" : ""}</option>`).join("");
  const CAMPOS = {
    clientes: [["nombre", "Nombre o razón social", "text", "full"], ["tipo", "Tipo", ["directo:Cliente directo", "agencia:Agencia", "marca:Marca"]], ["padre", "Agencia (si es una marca)", "cliTop"],
      ["cif", "CIF / NIF / VAT"], ["pais", "País"], ["direccion", "Dirección fiscal", "textarea", "full"], ["notas", "Notas", "textarea", "full"]],
    proyectos: [["titulo", "Proyecto", "text", "full"], ["cliente", "Cliente", "cli"], ["marca", "Marca"], ["estado", "Estado", ESTADOS.map(([k, n]) => k + ":" + n)],
      ["importe", "Importe (sin IVA)", "number"], ["entrega", "Fecha de entrega", "date"], ["piezas", "Nº de vídeos", "number"], ["notas", "Notas", "textarea", "full"]],
    facturas: [["numero", "Número"], ["fecha", "Fecha", "date"], ["cliente", "Cliente", "cli"], ["etiqueta", "Etiqueta (ej. Yadea x AT)"],
      ["concepto", "Concepto", "text", "full"], ["referencia", "Referencia (OC, contrato, campaña)", "text", "full"],
      ["base", "Base imponible", "number"], ["iva", "IVA (€)", "number"], ["irpf", "IRPF retenido (€)", "number"], ["total", "Total factura", "number"],
      ["cobrada", "Cobrada", "check"], ["fecha_cobro", "Fecha de cobro", "date"], ["proyecto", "Proyecto", "proy"], ["doc", "PDF", "doc", "full"]],
    gastos: [["fecha", "Fecha", "date"], ["proveedor", "Proveedor"], ["concepto", "Concepto", "text", "full"], ["categoria", "Categoría", ["Software:Software", "Gestoría:Gestoría", "Autónomos:Autónomos", "Equipo:Equipo", "Despacho:Despacho", "Vestuario y atrezo:Vestuario y atrezo", "Viajes:Viajes", "Comidas:Comidas", "Colaboradores:Colaboradores", "Publicidad:Publicidad", "Internet y teléfono:Internet y teléfono", "Formación:Formación", "Otros:Otros"]],
      ["total", "Total con IVA", "number"], ["iva_pct", "IVA %", ["21:21 %", "10:10 %", "4:4 %", "0:0 %"]], ["doc", "PDF", "doc", "full"]],
    contratos: [["titulo", "Contrato", "text", "full"], ["cliente", "Cliente", "cli"], ["fecha", "Fecha de firma", "date"], ["importe", "Importe (sin IVA)", "number"],
      ["derechos_desde", "Derechos desde", "date"], ["derechos_hasta", "Derechos hasta", "date"], ["canales", "Canales (orgánico, paid…)", "text", "full"], ["doc", "PDF", "doc", "full"], ["notas", "Notas", "textarea", "full"]],
  };
  const NOMBRE = { clientes: "cliente", proyectos: "proyecto", facturas: "factura", gastos: "gasto", contratos: "contrato" };
  function campo([k, lab, tipo = "text", ancho], v) {
    const cls = ancho === "full" ? "full" : "";
    if (tipo === "check") return `<label class="chk ${cls}"><input type="checkbox" name="${k}" ${v ? "checked" : ""}> ${lab}</label>`;
    if (tipo === "textarea") return `<label class="${cls}">${lab}<textarea name="${k}">${esc(v)}</textarea></label>`;
    if (tipo === "cli" || tipo === "cliTop") return `<label class="${cls}">${lab}<select name="${k}">${opcClientes(v, tipo === "cliTop")}</select></label>`;
    if (tipo === "proy") return `<label class="${cls}">${lab}<select name="${k}"><option value="">—</option>${D.proyectos.map((p) => `<option value="${p.id}" ${p.id === v ? "selected" : ""}>${esc(p.titulo)}</option>`).join("")}</select></label>`;
    if (Array.isArray(tipo)) return `<label class="${cls}">${lab}<select name="${k}">${tipo.map((o) => { const [val, t] = o.split(":"); return `<option value="${val}" ${String(v ?? "") === val ? "selected" : ""}>${t}</option>`; }).join("")}</select></label>`;
    if (tipo === "doc") return `<label class="${cls}">${lab}<input type="hidden" name="doc" value="${esc(v || "")}"><span style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">${v ? `<button type="button" class="docb" data-doc="${esc(v)}">${ic("file")}${esc(D.docs[v]?.nombre || "Ver PDF")}</button>` : `<span class="sub" style="color:var(--mut2)">Sin documento</span>`}<input type="file" name="archivo" accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx" style="width:auto;padding:6px"></span></label>`;
    return `<label class="${cls}">${lab}<input type="${tipo}" name="${k}" value="${esc(v ?? "")}" ${tipo === "number" ? 'step="0.01"' : ""}></label>`;
  }
  function abrirFicha(col, id) {
    const r = id ? D[col].find((x) => x.id === id) : { estado: "propuesta", tipo: "directo", iva_pct: 21, fecha: hoy(), pais: "España" };
    if (!r) return;
    $("#fTitulo").textContent = (id ? "Editar " : "Nuevo ") + NOMBRE[col];
    $("#fCuerpo").innerHTML = `<form id="fForm"><div class="fg">${CAMPOS[col].map((c) => campo(c, r[c[0]])).join("")}</div>
      <div class="f-acc">${id ? `<button type="button" class="btn btn-d" id="fBorrar">Borrar</button>` : "<span></span>"}<button class="btn btn-p">Guardar</button></div></form>`;
    abrir();
    const form = $("#fForm");
    form.querySelectorAll("[data-doc]").forEach((b) => b.addEventListener("click", () => verDoc(b.dataset.doc)));
    // Factura: el total se calcula solo si cambias base / IVA / IRPF
    if (col === "facturas") {
      const calc = () => { const n = (k) => parseFloat(form.elements[k].value) || 0; form.elements.total.value = (n("base") + n("iva") - n("irpf")).toFixed(2); };
      form.elements.base.addEventListener("input", () => { const b = parseFloat(form.elements.base.value) || 0; form.elements.iva.value = (b * 0.21).toFixed(2); form.elements.irpf.value = (b * 0.15).toFixed(2); calc(); });
      ["iva", "irpf"].forEach((k) => form.elements[k].addEventListener("input", calc));
    }
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = e.submitter; btn.disabled = true;
      try {
        const body = {};
        for (const [k, , tipo] of CAMPOS[col]) {
          if (tipo === "doc") continue;
          const el = form.elements[k]; if (!el) continue;
          body[k] = tipo === "check" ? el.checked : tipo === "number" ? (el.value === "" ? 0 : Number(el.value)) : el.value;
        }
        const file = form.elements.archivo?.files?.[0];
        body.doc = form.elements.doc?.value || "";
        if (file) {
          const fd = new FormData(); fd.append("archivo", file);
          const up = await api("/api/negocio-docs", { body: fd }); body.doc = up.id; D.docs[up.id] = { nombre: up.nombre };
        }
        const res = await api(id ? `/api/negocio/${col}/${id}` : `/api/negocio/${col}`, { method: id ? "PUT" : "POST", body });
        if (id) Object.assign(r, res); else D[col].push(res);
        cerrar(); toast("Guardado"); pinta();
      } catch (err) { toast(err.message); btn.disabled = false; }
    });
    $("#fBorrar")?.addEventListener("click", async () => {
      if (!confirm(`¿Borrar este ${NOMBRE[col]}? No se puede deshacer.`)) return;
      await api(`/api/negocio/${col}/${id}`, { method: "DELETE" });
      D[col] = D[col].filter((x) => x.id !== id); cerrar(); toast("Borrado"); pinta();
    });
  }
  // ── Generar factura: número automático y PDF con la plantilla de siempre ──
  const MENCION69 = "Operación no sujeta a IVA español: servicio localizado en la sede del destinatario, establecido fuera de España (art. 69.Uno.1º Ley 37/1992 del IVA). Sin retención de IRPF.";
  function abrirGenerar() {
    const max = D.facturas.filter((f) => !f.rectificativa).reduce((m, f) => Math.max(m, parseInt(f.numero, 10) || 0), 0);
    $("#fTitulo").textContent = "Nueva factura";
    $("#fCuerpo").innerHTML = `<form id="gForm">
      <div class="g-num">Factura nº <b>${String(max + 1).padStart(3, "0")}</b></div>
      <div class="fg">
        <label class="full">Cliente<select name="cliente" required>${opcClientes("")}</select></label>
        <div class="full g-fiscal" id="gFiscal" hidden></div>
        <label>Fecha<input type="date" name="fecha" value="${hoy()}" required></label>
        <label>Nombre en la factura<input name="etiqueta" placeholder="Yadea x AT"></label>
        <label class="full">Concepto<input name="concepto" required maxlength="160" value="Servicios de vídeo"></label>
        <label class="full">Referencia: OC, contrato o campaña<input name="referencia" required maxlength="160" placeholder="AOC017370 · Contrato 18/12/2026…"></label>
        <label>Cantidad<input type="number" name="cantidad" min="1" step="1" value="1" required></label>
        <label>Importe total sin IVA<input type="number" name="base" min="0.01" step="0.01" required placeholder="0,00"></label>
        <label>IVA<select name="iva_pct"><option value="21">21 %</option><option value="10">10 %</option><option value="0">0 %</option></select></label>
        <label>IRPF<select name="irpf_pct"><option value="15">15 %</option><option value="7">7 %</option><option value="0">0 %</option></select></label>
        ${D.proyectos.length ? `<label class="full">Proyecto (opcional)<select name="proyecto"><option value="">—</option>${D.proyectos.filter((p) => !p.factura).map((p) => `<option value="${p.id}">${esc(p.titulo)}</option>`).join("")}</select></label>` : ""}
        <label class="full" id="gMen" hidden>Mención al pie<textarea name="mencion"></textarea></label>
      </div>
      <div class="g-tot" id="gTot"></div>
      <div class="f-acc"><button type="button" class="btn btn-s" id="gManual">Apuntar una ya hecha</button><button class="btn btn-p">Generar factura</button></div></form>`;
    abrir();
    const form = $("#gForm"), el = form.elements;
    const tot = () => {
      const b = parseFloat(el.base.value) || 0, i = Math.round(b * el.iva_pct.value) / 100, r = Math.round(b * el.irpf_pct.value) / 100;
      $("#gTot").innerHTML = `<span>Base<b class="num">${eur2(b)}</b></span><span>IVA<b class="num">+ ${eur2(i)}</b></span><span>IRPF<b class="num">− ${eur2(r)}</b></span><span class="t">Total<b class="num">${eur2(b + i - r)}</b></span>`;
    };
    el.cliente.addEventListener("change", () => {
      const c = cli(el.cliente.value), f = c?.padre && cli(c.padre) ? cli(c.padre) : c;
      const box = $("#gFiscal"); box.hidden = !c; if (!c) return;
      const falta = !f.cif || !f.direccion;
      box.className = "full g-fiscal" + (falta ? " mal" : "");
      box.textContent = [f.nombre, f.direccion, f.cif].filter(Boolean).join("\n") + (falta ? "\nFaltan datos fiscales: complétalos en la ficha del cliente." : "");
      const ult = D.facturas.filter((x) => x.cliente === c.id && x.etiqueta).sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
      el.etiqueta.value = ult?.etiqueta || (c.padre ? `${c.nombre} x ${f.nombre}` : c.nombre);
      const fuera = (f.pais || "España") !== "España";
      el.iva_pct.value = fuera ? "0" : "21"; el.irpf_pct.value = fuera ? "0" : "15";
      $("#gMen").hidden = !fuera; el.mencion.value = fuera ? MENCION69 : ""; tot();
    });
    ["base", "iva_pct", "irpf_pct"].forEach((k) => el[k].addEventListener("input", tot)); tot();
    $("#gManual").addEventListener("click", () => abrirFicha("facturas"));
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = e.submitter; btn.disabled = true; btn.textContent = "Generando…";
      try {
        const body = Object.fromEntries(new FormData(form).entries());
        const f = await api("/api/negocio/generar-factura", { body });
        await cargar(); anio = anioDe(f.fecha); if (![...$("#anio").options].some((o) => +o.value === anio)) $("#anio").insertAdjacentHTML("afterbegin", `<option>${anio}</option>`);
        $("#anio").value = anio; pinta();
        $("#fTitulo").textContent = "Factura " + f.numero + " creada";
        $("#fCuerpo").innerHTML = `<div class="g-ok">${ic("invoice")}<b>${esc(f.archivo)}</b><span class="num">${eur2(f.total)}</span></div>
          <button class="btn btn-p" id="gVer">Ver el PDF</button><button class="btn" id="gBajar">Descargar</button>
          <p class="g-nota">Tu ordenador la guardará en la carpeta de facturas emitidas del mes en cuanto esté encendido.</p>`;
        $("#gVer").addEventListener("click", () => verDoc(f.doc)); $("#gBajar").addEventListener("click", () => bajarDoc(f.doc, f.archivo));
      } catch (err) { toast(err.message); btn.disabled = false; btn.textContent = "Generar factura"; }
    });
  }
  async function bajarDoc(id, nombre) {
    const r = await fetch(`${API}/api/negocio-docs/${id}`, { headers: { Authorization: "Bearer " + token } });
    if (!r.ok) return toast("No se ha podido descargar");
    const a = document.createElement("a"); a.href = URL.createObjectURL(await r.blob()); a.download = nombre; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  function fichaCliente(id) {
    const c = cli(id); if (!c) return;
    const ids = [id, ...D.clientes.filter((h) => h.padre === id).map((h) => h.id)];
    const fs = D.facturas.filter((f) => ids.includes(f.cliente)).sort((a, b) => b.fecha.localeCompare(a.fecha));
    const ps = D.proyectos.filter((p) => ids.includes(p.cliente));
    const ks = D.contratos.filter((k) => ids.includes(k.cliente));
    const y = new Date().getFullYear();
    const pend = fs.filter((f) => cuenta(f) && !f.rectificativa && !f.cobrada).reduce((a, f) => a + (+f.total || 0), 0);
    $("#fTitulo").textContent = c.nombre;
    $("#fCuerpo").innerHTML = `
      <div class="stats"><div><small>${y}</small><b class="num">${eur(totalCliente(id, y))}</b></div><div><small>${y - 1}</small><b class="num">${eur(totalCliente(id, y - 1))}</b></div><div><small>Pendiente</small><b class="num">${eur(pend)}</b></div></div>
      ${c.cif || c.direccion ? `<div class="sub" style="color:var(--mut);font-size:13px;white-space:pre-line">${esc([c.cif, c.direccion, c.pais].filter(Boolean).join("\n"))}</div>` : ""}
      ${c.notas ? `<div style="font-size:13.5px;white-space:pre-line">${esc(c.notas)}</div>` : ""}
      <div class="f-sec">Proyectos</div><div class="mini">${ps.map((p) => `<div class="it" data-go="proyectos:${p.id}"><span>${esc(p.titulo)}</span><span class="pill mut">${ESTADOS.find((e) => e[0] === p.estado)?.[1] || ""}</span></div>`).join("") || `<div class="vacio">—</div>`}</div>
      <div class="f-sec">Contratos</div><div class="mini">${ks.map((k) => `<div class="it" data-go="contratos:${k.id}"><span>${esc(k.titulo)}</span><span class="sub">${k.derechos_hasta ? "hasta " + fdate(k.derechos_hasta) : ""}</span></div>`).join("") || `<div class="vacio">—</div>`}</div>
      <div class="f-sec">Facturas (${fs.length})</div><div class="mini">${fs.slice(0, 40).map((f) => `<div class="it" data-go="facturas:${f.id}"><span>${esc(f.numero)} · ${fdate(f.fecha)} · ${esc(cliNombre(f.cliente))}</span><b class="num">${eur2(f.total)}</b></div>`).join("") || `<div class="vacio">—</div>`}</div>
      <div class="f-acc"><span></span><button class="btn" id="fEditCli">Editar datos del cliente</button></div>`;
    abrir();
    $("#fCuerpo").querySelectorAll("[data-go]").forEach((e) => e.addEventListener("click", () => { const [col, i] = e.dataset.go.split(":"); abrirFicha(col, i); }));
    $("#fEditCli").addEventListener("click", () => abrirFicha("clientes", id));
  }
  function abrir() { $("#velo").hidden = false; $("#ficha").hidden = false; pintaIconos($("#ficha")); }
  function cerrar() { $("#velo").hidden = true; $("#ficha").hidden = true; }
  $("#velo").addEventListener("click", cerrar); $("#fCerrar").addEventListener("click", cerrar);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") cerrar(); });

  // ── Seguridad: últimos accesos + cerrar todas las sesiones ───────────────
  $("#btnSeguridad").addEventListener("click", async () => {
    $("#fTitulo").textContent = "Seguridad";
    $("#fCuerpo").innerHTML = `<p style="margin:0;color:var(--mut);font-size:13.5px">Entrada con contraseña + código de la app. La sesión dura 12 horas y se borra al cerrar el navegador. Los PDF solo se abren con la sesión iniciada.</p>
      <a class="btn" href="/panel/#cambiar-clave" style="text-decoration:none">Cambiar contraseña</a>
      <button class="btn btn-d" id="cerrarTodas">Cerrar todas las sesiones (también esta)</button><div class="f-sec">Últimos accesos</div><div class="mini" id="accesos"><div class="vacio">Cargando…</div></div>`;
    abrir();
    $("#cerrarTodas").addEventListener("click", async () => { if (!confirm("¿Cerrar la sesión en todos los dispositivos?")) return; await api("/api/negocio/cerrar-sesiones", { body: {} }); salir("Sesiones cerradas en todos los dispositivos."); cerrar(); });
    const EV = { entrada: "Entrada", contraseña_incorrecta: "Contraseña incorrecta", codigo_incorrecto: "Código incorrecto", bloqueado: "Bloqueado por intentos", cerrar_todas: "Cerró todas las sesiones", contraseña_cambiada: "Contraseña cambiada" };
    const acc = await api("/api/negocio/accesos");
    $("#accesos").innerHTML = acc.map((a) => `<div class="it" style="cursor:default"><span>${esc(EV[a.ev] || a.ev)}</span><span class="sub">${new Date(a.ts).toLocaleString("es-ES")} · ${esc(a.ip)}</span></div>`).join("") || `<div class="vacio">—</div>`;
  });

  // ── Arranque ──────────────────────────────────────────────────────────────
  pintaIconos();
  if (token) arrancar(); else salir();
})();
