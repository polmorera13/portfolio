import express from "express";
import cors from "cors";
import multer from "multer";
import jwt from "jsonwebtoken";
import { Resend } from "resend";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import fss from "node:fs";
import path from "node:path";
import nodeCryptoTop from "node:crypto";
import PDFDocument from "pdfkit";

const execFileP = promisify(execFile);

// ── Config ──────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 8080;
const MEDIA_DIR = process.env.MEDIA_DIR || "/data/media";
const THUMB_DIR = path.join(MEDIA_DIR, "thumbs");
const CATALOG_PATH = process.env.CATALOG_PATH || "/data/catalog.json";
const HERO_PATH = process.env.HERO_PATH || "/data/hero.json";
const HERO_SLOT_KEYS = ["1", "2", "3", "4", "5", "6", "7"];
// Vídeos de "Qué produzco": junto a hero.json en /data
const SERVICES_PATH = process.env.SERVICES_PATH || path.join(path.dirname(HERO_PATH), "services.json");
// Cuántos vídeos lleva cada servicio
const SERVICE_SLOTS = { ads: 1, organic: 1, corporate: 3 };
// Casos de éxito / KPIs: junto a hero.json en /data; sus archivos en /data/media/cases
const CASES_PATH = process.env.CASES_PATH || path.join(path.dirname(HERO_PATH), "cases.json");
const CASES_MEDIA_DIR = path.join(process.env.MEDIA_DIR || "/data/media", "cases");
const MEDIA_BASE = process.env.MEDIA_BASE || "https://media.polmorera.es";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";
const JWT_SECRET = process.env.JWT_SECRET || nodeCryptoTop.randomBytes(32).toString("hex");
// Esta clave estuvo escrita en el código (repo público): no abre nada, aunque siga en el entorno.
const CLAVES_ANULADAS = ["polmorera13"];
// Las sesiones de admin y panel emitidas antes del cierre (27/12/2026) ya no valen.
const SESIONES_DESDE = 1798368450;
let sesionesDesde = SESIONES_DESDE; // sube al cambiar la contraseña (config.sesiones_desde)
const RESEND_API_KEY = process.env.RESEND_API_KEY;
const CONTACT_TO = process.env.CONTACT_DESTINATION_EMAIL || "hello@polmorera.es";
const CONTACT_FROM = process.env.CONTACT_FROM || "Portfolio <noreply@polmorera.es>";

const CATEGORY_LABEL = {
  ads: "Paid media",
  organic: "Orgánico",
  corporate: "Corporativo",
  street: "Street content",
  hero: "Hero",
};
const VALID_CATEGORIES = ["ads", "organic", "corporate", "street"];

// ── App ─────────────────────────────────────────────────────────────────────
const app = express();
app.use(cors());
app.use(express.json());

const upload = multer({
  dest: "/tmp/uploads",
  limits: { fileSize: 200 * 1024 * 1024 }, // 200 MB
});

// ── Catalog helpers ───────────────────────────────────────────────────────────
async function readCatalog() {
  try {
    const raw = await fs.readFile(CATALOG_PATH, "utf8");
    return JSON.parse(raw);
  } catch {
    return [];
  }
}
async function writeCatalog(list) {
  await fs.writeFile(CATALOG_PATH, JSON.stringify(list, null, 2), "utf8");
}

async function readHero() {
  try {
    return JSON.parse(await fs.readFile(HERO_PATH, "utf8"));
  } catch {
    return {};
  }
}
async function writeHero(cfg) {
  await fs.writeFile(HERO_PATH, JSON.stringify(cfg, null, 2), "utf8");
}

async function readServices() {
  try {
    return JSON.parse(await fs.readFile(SERVICES_PATH, "utf8"));
  } catch {
    return {};
  }
}
async function writeServices(cfg) {
  await fs.writeFile(SERVICES_PATH, JSON.stringify(cfg, null, 2), "utf8");
}

async function readCases() {
  try {
    const list = JSON.parse(await fs.readFile(CASES_PATH, "utf8"));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
async function writeCases(list) {
  await fs.writeFile(CASES_PATH, JSON.stringify(list, null, 2), "utf8");
}

// ── Saneado de un caso (solo campos conocidos, textos acotados) ───────────────
const str = (v, max = 600) => (typeof v === "string" ? v.slice(0, max) : "");
const tri = (v, max = 600) => ({ es: str(v?.es, max), en: str(v?.en, max), ca: str(v?.ca, max) });
const mediaPath = (v) => {
  const p = str(v, 200);
  // Solo rutas dentro del servidor de vídeos (sin ../ ni URLs externas)
  return /^[a-z0-9][a-z0-9._/-]*$/i.test(p) && !p.includes("..") ? p : "";
};
function normalizeCase(input, existing = {}) {
  const c = input || {};
  return {
    id: existing.id || crypto.randomUUID(),
    published: c.published === undefined ? existing.published ?? false : !!c.published,
    brandName: str(c.brandName, 80),
    brandLogo: mediaPath(c.brandLogo) || (str(c.brandLogo, 200).startsWith("/logos/") ? str(c.brandLogo, 200) : ""),
    platform: str(c.platform, 60),
    campaignType: tri(c.campaignType, 80),
    industry: tri(c.industry, 80),
    title: tri(c.title, 160),
    description: tri(c.description, 700),
    quote: tri(c.quote, 300),
    quoteAuthor: str(c.quoteAuthor, 80),
    insight: tri(c.insight, 700),
    disclaimer: tri(c.disclaimer, 400),
    kpis: (Array.isArray(c.kpis) ? c.kpis : []).slice(0, 8).map((k) => ({
      value: str(k?.value, 30),
      label: tri(k?.label, 80),
      context: tri(k?.context, 160),
      highlight: !!k?.highlight,
    })),
    chart: {
      title: tri(c.chart?.title, 120),
      bars: (Array.isArray(c.chart?.bars) ? c.chart.bars : []).slice(0, 8).map((b) => ({
        label: tri(b?.label, 80),
        value: Number.isFinite(Number(b?.value)) ? Number(b.value) : 0,
        display: str(b?.display, 40),
      })),
    },
    videos: (Array.isArray(c.videos) ? c.videos : []).slice(0, 8).map((v) => ({
      file: mediaPath(v?.file),
      poster: mediaPath(v?.poster),
      name: str(v?.name, 80),
      label: tri(v?.label, 60),
      aspect: v?.aspect === "16:9" ? "16:9" : "9:16",
    })),
    evidence: (Array.isArray(c.evidence) ? c.evidence : []).slice(0, 8).map((e) => ({
      image: mediaPath(e?.image),
      alt: tri(e?.alt, 160),
      description: tri(e?.description, 300),
      visible: e?.visible === undefined ? true : !!e.visible,
    })),
  };
}

function slugify(name) {
  const base = name.replace(/\.[^.]+$/, "");
  return (
    base
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60)
      .replace(/-$/, "") || "video"
  );
}

async function probeAspect(filePath) {
  try {
    const { stdout } = await execFileP("ffprobe", [
      "-v", "error",
      "-select_streams", "v:0",
      "-show_entries", "stream=width,height",
      "-of", "csv=s=x:p=0",
      filePath,
    ]);
    const [w, h] = stdout.trim().split("x").map(Number);
    if (w && h) return w > h ? "16:9" : "9:16";
  } catch {}
  return "9:16";
}

async function makeThumb(filePath, thumbPath) {
  await fs.mkdir(THUMB_DIR, { recursive: true });
  await execFileP("ffmpeg", [
    "-y", "-ss", "0.2", "-i", filePath,
    "-vframes", "1", "-vf", "scale=-2:720", "-q:v", "4",
    thumbPath,
  ]);
}

// ── Auth ──────────────────────────────────────────────────────────────────────
function requireAuth(req, res, next) {
  const h = req.headers.authorization || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: "no_token" });
  try {
    const p = jwt.verify(token, JWT_SECRET);
    if (!["admin", "panel"].includes(p.role) || p.iat < sesionesDesde) throw new Error("rol");
    next();
  } catch {
    res.status(401).json({ error: "bad_token" });
  }
}

// ── Routes ────────────────────────────────────────────────────────────────────
app.get("/api/health", (_req, res) => res.json({ ok: true }));

// ── Seguridad básica ────────────────────────────────────────────────────────
// IP real del visitante: Traefik AÑADE la IP que ve al final de X-Forwarded-For, así que
// la buena es la última (la primera la puede inventar el propio navegador).
function clientIp(req) {
  const xff = String(req.headers["x-forwarded-for"] || "").split(",").map((x) => x.trim()).filter(Boolean);
  return xff.length ? xff[xff.length - 1] : String(req.socket?.remoteAddress || "");
}
// Freno a intentos de contraseña por IP: max fallos → bloqueo de minutos
function makeFreno(max, minutos) {
  const m = new Map();
  return {
    bloqueado(ip) { const f = m.get(ip); return !!(f && f.hasta > Date.now()); },
    fallo(ip) {
      const f = m.get(ip) || { n: 0, hasta: 0 };
      f.n += 1;
      if (f.n >= max) { f.n = 0; f.hasta = Date.now() + minutos * 60 * 1000; }
      m.set(ip, f);
    },
    ok(ip) { m.delete(ip); },
  };
}
function igualSeguro(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || !a || !b) return false;
  const ha = nodeCryptoTop.createHash("sha256").update(a).digest();
  const hb = nodeCryptoTop.createHash("sha256").update(b).digest();
  return nodeCryptoTop.timingSafeEqual(ha, hb);
}
const frenoAdmin = makeFreno(8, 15);
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

const adminPassOk = (pw) => !!ADMIN_PASSWORD && !CLAVES_ANULADAS.includes(ADMIN_PASSWORD) && igualSeguro(pw, ADMIN_PASSWORD);
app.post("/api/login", async (req, res) => {
  const ip = clientIp(req);
  if (frenoAdmin.bloqueado(ip)) return res.status(429).json({ error: "demasiados intentos, espera 15 minutos" });
  const { password } = req.body || {};
  if (!adminPassOk(password) && !panelPassOk(await panelConfig(), password)) {
    frenoAdmin.fallo(ip);
    return res.status(401).json({ error: "invalid" });
  }
  frenoAdmin.ok(ip);
  const token = jwt.sign({ role: "admin" }, JWT_SECRET, { expiresIn: "30d" });
  res.json({ token });
});

// Public: active videos for the site
app.get("/api/videos", async (_req, res) => {
  const list = await readCatalog();
  res.json(list.filter((v) => v.is_active !== false));
});

// Admin: full list (incl. inactive)
app.get("/api/admin/videos", requireAuth, async (_req, res) => {
  res.json(await readCatalog());
});

// Public: which video sits in each hero slot
app.get("/api/hero", async (_req, res) => {
  res.json(await readHero());
});

// Admin: set hero slots. Body: { slots: { "1": slug|null, ... } } (partial ok)
app.put("/api/admin/hero", requireAuth, async (req, res) => {
  const { slots } = req.body || {};
  if (!slots || typeof slots !== "object") return res.status(400).json({ error: "bad_body" });
  const catalog = await readCatalog();
  const known = new Set(catalog.map((v) => v.storage_path));
  const cfg = await readHero();
  for (const [k, slug] of Object.entries(slots)) {
    if (!HERO_SLOT_KEYS.includes(k)) return res.status(400).json({ error: "bad_slot", slot: k });
    if (slug !== null && !known.has(slug)) return res.status(400).json({ error: "unknown_video", slot: k });
    cfg[k] = slug;
  }
  await writeHero(cfg);
  res.json(cfg);
});

// Public: vídeos de cada servicio de "Qué produzco"
app.get("/api/services", async (_req, res) => {
  res.json(await readServices());
});

// Admin: vídeos de los servicios. Body: { services: { ads: [slug], organic: [slug], corporate: [slug, slug, slug] } } (parcial ok)
app.put("/api/admin/services", requireAuth, async (req, res) => {
  const { services } = req.body || {};
  if (!services || typeof services !== "object") return res.status(400).json({ error: "bad_body" });
  const catalog = await readCatalog();
  const known = new Set(catalog.map((v) => v.storage_path));
  const cfg = await readServices();
  for (const [key, list] of Object.entries(services)) {
    if (!(key in SERVICE_SLOTS)) return res.status(400).json({ error: "bad_service", service: key });
    if (!Array.isArray(list) || list.length > SERVICE_SLOTS[key]) return res.status(400).json({ error: "bad_list", service: key });
    for (const slug of list) {
      if (slug !== null && !known.has(slug)) return res.status(400).json({ error: "unknown_video", service: key });
    }
    cfg[key] = list;
  }
  await writeServices(cfg);
  res.json(cfg);
});

// ── Casos de éxito / KPIs ───────────────────────────────────────────────────
// Public: solo los publicados, en su orden
app.get("/api/cases", async (_req, res) => {
  res.json((await readCases()).filter((c) => c.published));
});

// Admin: todos
app.get("/api/admin/cases", requireAuth, async (_req, res) => {
  res.json(await readCases());
});

// Admin: crear (al final de la lista, oculto por defecto)
app.post("/api/admin/cases", requireAuth, async (req, res) => {
  const list = await readCases();
  const created = normalizeCase({ published: false, ...(req.body || {}) });
  list.push(created);
  await writeCases(list);
  res.json(created);
});

// Admin: reordenar. Body: { ids: [...] }
app.put("/api/admin/cases/reorder", requireAuth, async (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids : null;
  if (!ids) return res.status(400).json({ error: "bad_body" });
  const list = await readCases();
  const byId = new Map(list.map((c) => [c.id, c]));
  const ordered = ids.map((id) => byId.get(id)).filter(Boolean);
  for (const c of list) if (!ids.includes(c.id)) ordered.push(c);
  await writeCases(ordered);
  res.json(ordered);
});

// Admin: guardar un caso entero
app.put("/api/admin/cases/:id", requireAuth, async (req, res) => {
  const list = await readCases();
  const i = list.findIndex((c) => c.id === req.params.id);
  if (i < 0) return res.status(404).json({ error: "not_found" });
  list[i] = normalizeCase(req.body, list[i]);
  await writeCases(list);
  res.json(list[i]);
});

// Admin: borrar
app.delete("/api/admin/cases/:id", requireAuth, async (req, res) => {
  const list = await readCases();
  const next = list.filter((c) => c.id !== req.params.id);
  if (next.length === list.length) return res.status(404).json({ error: "not_found" });
  await writeCases(next);
  res.json({ ok: true });
});

// Admin: subir un vídeo (MP4/WebM/MOV) o una imagen (JPG/PNG/WebP) para un caso.
// Devuelve { file, poster } con rutas relativas a media.polmorera.es.
app.post("/api/admin/cases/upload", requireAuth, upload.single("file"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "no_file" });
    const original = req.file.originalname || "archivo";
    const ext = (path.extname(original).toLowerCase() || "").replace(".jpeg", ".jpg");
    const isVideo = [".mp4", ".webm", ".mov"].includes(ext);
    const isImage = [".jpg", ".png", ".webp"].includes(ext);
    if (!isVideo && !isImage) {
      await fs.unlink(req.file.path).catch(() => {});
      return res.status(400).json({ error: "bad_type" });
    }
    await fs.mkdir(CASES_MEDIA_DIR, { recursive: true });
    const base = `${slugify(original)}-${Date.now().toString(36)}`;
    const name = base + (ext === ".mov" ? ".mp4" : ext);
    const dest = path.join(CASES_MEDIA_DIR, name);
    await fs.copyFile(req.file.path, dest);
    await fs.unlink(req.file.path).catch(() => {});
    let poster = null;
    let aspect = null;
    if (isVideo) {
      aspect = await probeAspect(dest);
      // Un solo fotograma, con prioridad baja: no carga el servidor
      await execFileP("nice", ["-n", "19", "ffmpeg", "-y", "-ss", "0.2", "-i", dest, "-vframes", "1", "-vf", "scale=-2:720", "-q:v", "4", path.join(CASES_MEDIA_DIR, base + ".jpg")])
        .then(() => { poster = `cases/${base}.jpg`; })
        .catch(() => {});
    }
    res.json({ file: `cases/${name}`, poster, aspect, kind: isVideo ? "video" : "image" });
  } catch (e) {
    console.error("case upload error", e);
    res.status(500).json({ error: "upload_failed" });
  }
});

// Contact form
app.post("/api/contact", async (req, res) => {
  const { name, email, message, type, website } = req.body || {};
  // type: "quote" (presupuesto, por defecto) o "proposal" (propuesta gratis con
  // 3 ideas de vídeo; "videos3" es el nombre antiguo y se sigue aceptando).
  const kind = type === "proposal" || type === "videos3" ? "proposal" : "quote";
  const site = String(website || "").trim().slice(0, 300);
  if (!name?.trim() || !email?.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: "invalid" });
  }
  if (kind === "proposal" && !site) return res.status(400).json({ error: "website_required" });
  if (!RESEND_API_KEY) return res.status(500).json({ error: "server_misconfigured" });
  try {
    const resend = new Resend(RESEND_API_KEY);
    const tag = kind === "proposal" ? "[Propuesta gratis]" : "[Presupuesto]";
    const kindLabel = kind === "proposal" ? "Propuesta gratis con 3 ideas de vídeo" : "Un presupuesto";
    await resend.emails.send({
      from: CONTACT_FROM,
      to: CONTACT_TO,
      reply_to: email,
      subject: `${tag} ${name.trim()}`,
      text: [
        `Qué necesita: ${kindLabel}`,
        `Nombre y empresa: ${name.trim()}`,
        `Email: ${email.trim()}`,
        `Web o Instagram: ${site || "(no indicado)"}`,
        "",
        message?.trim() || "(sin mensaje)",
      ].join("\n"),
    });
    res.json({ ok: true });
  } catch (e) {
    console.error("contact error", e);
    res.status(500).json({ error: "send_failed" });
  }
});

// ── Propuesta Vestadium (polmorera.es/vestadium) ──────────────────────────────
// Mismas reglas que las funciones vestadium_leer / vestadium_responder del SQL:
// solo con la clave del enlace de revisión (?k=...). Se guarda en /data/vestadium.json.
const VESTADIUM_PATH = process.env.VESTADIUM_PATH || path.join(path.dirname(HERO_PATH), "vestadium.json");
const VESTADIUM_KEY = process.env.VESTADIUM_KEY || "vst-idbb2yxwsqk18g";
const VESTADIUM_NEEDS = ["web", "movil", "marca", "legal", "claim", "test", "calendario"];
let vestadiumQueue = Promise.resolve();

async function readVestadium() {
  try {
    const obj = JSON.parse(await fs.readFile(VESTADIUM_PATH, "utf8"));
    return obj && typeof obj === "object" && !Array.isArray(obj) ? obj : {};
  } catch {
    return {};
  }
}
const vestadiumRows = (obj) => Object.values(obj).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
function vestadiumKeyOk(req, res) {
  if (req.body?.p_key !== VESTADIUM_KEY) {
    res.status(401).json({ error: "clave no válida" });
    return false;
  }
  return true;
}

app.post("/api/vestadium/vestadium_leer", async (req, res) => {
  if (!vestadiumKeyOk(req, res)) return;
  res.set("Cache-Control", "no-store");
  res.json(vestadiumRows(await readVestadium()));
});

app.post("/api/vestadium/vestadium_responder", async (req, res) => {
  if (!vestadiumKeyOk(req, res)) return;
  const { p_tipo, p_clave, p_estado, p_nota, p_autor } = req.body || {};
  const estado = p_estado === null || p_estado === undefined ? null : p_estado;
  if (estado !== null && typeof estado !== "string") return res.status(400).json({ error: "estado no válido" });
  if (p_tipo === "review") {
    if (!["v1", "v2", "v3"].includes(p_clave)) return res.status(400).json({ error: "vídeo no válido" });
    if (estado !== null && !["ok", "changes"].includes(estado)) return res.status(400).json({ error: "estado no válido" });
  } else if (p_tipo === "need") {
    if (!VESTADIUM_NEEDS.includes(p_clave)) return res.status(400).json({ error: "pregunta no válida" });
    if (estado !== null && estado.length > 60) return res.status(400).json({ error: "respuesta no válida" });
  } else {
    return res.status(400).json({ error: "tipo no válido" });
  }
  const id = `${p_tipo}:${p_clave}`;
  const job = vestadiumQueue.then(async () => {
    const all = await readVestadium();
    all[id] = {
      id,
      tipo: p_tipo,
      clave: p_clave,
      estado,
      nota: str(p_nota, 1000),
      autor: str(p_autor, 80),
      updated_at: new Date().toISOString(),
    };
    // Los comentarios de "Pedir cambios" se acumulan (no los pisa la siguiente respuesta)
    const nota = str(p_nota, 1000).trim();
    if (p_tipo === "review" && estado === "changes" && nota) {
      const n = Object.keys(all).filter((k) => k.startsWith("comment:")).length;
      if (n < 500) {
        const cid = `comment:${p_clave}:${String(Date.now()).padStart(14, "0")}`;
        all[cid] = { id: cid, tipo: "comment", clave: p_clave, estado: null, nota, autor: str(p_autor, 80), updated_at: new Date().toISOString() };
      }
    }
    await fs.writeFile(VESTADIUM_PATH, JSON.stringify(all, null, 2), "utf8");
  });
  vestadiumQueue = job.catch(() => {});
  try {
    await job;
    res.status(204).end();
  } catch (e) {
    console.error("vestadium write error", e);
    res.status(500).json({ error: "write_failed" });
  }
});

// Panel: accesos a las páginas privadas (las claves solo salen con sesión iniciada)
app.get("/api/admin/enlaces", requireAuth, async (_req, res) => {
  const links = [
    { label: "Portfolio simple", url: "https://polmorera.es/portfolio-simple/" },
    { label: "Propuesta Vestadium", url: `https://polmorera.es/vestadium/?k=${encodeURIComponent(VESTADIUM_KEY)}` },
  ];
  // Las propuestas nuevas salen de /data/propuestas/claves.json ({ "<slug>": "<clave>" })
  const keys = await propKeys();
  for (const [slug, key] of Object.entries(keys)) {
    if (!propSlugOk(slug) || typeof key !== "string") continue;
    const name = slug.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
    links.push({ label: `Propuesta ${name}`, url: `https://polmorera.es/${slug}/?k=${encodeURIComponent(key)}` });
  }
  res.json(links);
});

// Panel: ver o borrar las respuestas (p. ej. las de prueba)
app.get("/api/admin/vestadium", requireAuth, async (_req, res) => {
  res.json(vestadiumRows(await readVestadium()));
});
app.delete("/api/admin/vestadium", requireAuth, async (_req, res) => {
  const job = vestadiumQueue.then(() => fs.writeFile(VESTADIUM_PATH, "{}", "utf8"));
  vestadiumQueue = job.catch(() => {});
  await job;
  res.json({ ok: true });
});

// ─────────────────────────────────────────────────────────────────────────────
// BLOQUE PARA server/index.js (repo polmorera13/portfolio) — se pega UNA sola vez,
// justo después del bloque "Propuesta Vestadium" (que se deja tal cual: su enlace ya
// está enviado al cliente). Usa las mismas utilidades que ya hay en ese archivo:
// app, fs (node:fs/promises), path, HERO_PATH, str() y requireAuth.
//
// Cada propuesta vive en polmorera.es/<slug>/ y guarda sus respuestas en
//   /data/propuestas/<slug>.json
// Su clave de revisión (la ?k= del enlace) está en
//   /data/propuestas/claves.json   →   { "<slug>": "<clave>", ... }
// Añadir un cliente = añadir su línea en claves.json (no hace falta redesplegar).
// ─────────────────────────────────────────────────────────────────────────────
const PROPUESTAS_DIR = process.env.PROPUESTAS_DIR || path.join(path.dirname(HERO_PATH), "propuestas");
const propSlugOk = (s) => typeof s === "string" && /^[a-z0-9-]{2,40}$/.test(s);
const propQueues = new Map();

async function propKeys() {
  try {
    const obj = JSON.parse(await fs.readFile(path.join(PROPUESTAS_DIR, "claves.json"), "utf8"));
    return obj && typeof obj === "object" ? obj : {};
  } catch {
    return {};
  }
}
async function readPropuesta(slug) {
  try {
    const obj = JSON.parse(await fs.readFile(path.join(PROPUESTAS_DIR, `${slug}.json`), "utf8"));
    return obj && typeof obj === "object" && !Array.isArray(obj) ? obj : {};
  } catch {
    return {};
  }
}
const propRows = (obj) => Object.values(obj).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
function propEnqueue(slug, fn) {
  const job = (propQueues.get(slug) || Promise.resolve()).then(fn);
  propQueues.set(slug, job.catch(() => {}));
  return job;
}
async function propKeyOk(req, res) {
  const slug = req.params.slug;
  if (!propSlugOk(slug)) {
    res.status(404).json({ error: "propuesta no encontrada" });
    return false;
  }
  const keys = await propKeys();
  if (!keys[slug] || req.body?.p_key !== keys[slug]) {
    res.status(401).json({ error: "clave no válida" });
    return false;
  }
  return true;
}

app.post("/api/propuestas/:slug/leer", async (req, res) => {
  if (!(await propKeyOk(req, res))) return;
  res.set("Cache-Control", "no-store");
  res.json(propRows(await readPropuesta(req.params.slug)));
});

app.post("/api/propuestas/:slug/responder", async (req, res) => {
  if (!(await propKeyOk(req, res))) return;
  const slug = req.params.slug;
  const { p_tipo, p_clave, p_estado, p_nota, p_autor } = req.body || {};
  const estado = p_estado === null || p_estado === undefined ? null : p_estado;
  if (estado !== null && typeof estado !== "string") return res.status(400).json({ error: "estado no válido" });
  if (p_tipo === "review") {
    // v1 … v9 (un bloque .review[data-video] por vídeo en la página)
    if (typeof p_clave !== "string" || !/^v[1-9]$/.test(p_clave)) return res.status(400).json({ error: "vídeo no válido" });
    if (estado !== null && !["ok", "changes"].includes(estado)) return res.status(400).json({ error: "estado no válido" });
  } else if (p_tipo === "need") {
    // la clave es el data-need de la pregunta en la página (web, legal, claim…)
    if (typeof p_clave !== "string" || !/^[a-z0-9-]{1,30}$/.test(p_clave)) return res.status(400).json({ error: "pregunta no válida" });
    if (estado !== null && estado.length > 60) return res.status(400).json({ error: "respuesta no válida" });
  } else if (p_tipo === "comment") {
    // comentario suelto en una fila o bloque de la página (data-row): se acumulan, nombre y texto obligatorios
    if (typeof p_clave !== "string" || !/^[a-z0-9-]{1,30}$/.test(p_clave)) return res.status(400).json({ error: "fila no válida" });
    const nota = str(p_nota, 1000).trim(), autor = str(p_autor, 80).trim();
    if (!nota || !autor) return res.status(400).json({ error: "falta el nombre o el comentario" });
    try {
      await propEnqueue(slug, async () => {
        await fs.mkdir(PROPUESTAS_DIR, { recursive: true });
        const all = await readPropuesta(slug);
        // p_edit = id de un comentario de esta misma fila: se reescribe (texto y nombre) y queda marcado como editado
        const edit = typeof req.body?.p_edit === "string" ? req.body.p_edit : null;
        if (edit) {
          const c = all[edit];
          if (!c || c.tipo !== "comment" || c.clave !== p_clave) throw Object.assign(new Error("no existe"), { code: 404 });
          all[edit] = { ...c, nota, autor, editado: true, updated_at: new Date().toISOString() };
        } else {
          const n = Object.keys(all).filter((k) => k.startsWith("comment:")).length;
          if (n < 500) {
            const cid = `comment:${p_clave}:${String(Date.now()).padStart(14, "0")}`;
            all[cid] = { id: cid, tipo: "comment", clave: p_clave, estado: null, nota, autor, updated_at: new Date().toISOString() };
          }
        }
        await fs.writeFile(path.join(PROPUESTAS_DIR, `${slug}.json`), JSON.stringify(all, null, 2), "utf8");
      });
      return res.status(204).end();
    } catch (e) {
      if (e && e.code === 404) return res.status(404).json({ error: "comentario no encontrado" });
      console.error("propuesta comment error", slug, e);
      return res.status(500).json({ error: "write_failed" });
    }
  } else {
    return res.status(400).json({ error: "tipo no válido" });
  }
  const id = `${p_tipo}:${p_clave}`;
  try {
    await propEnqueue(slug, async () => {
      await fs.mkdir(PROPUESTAS_DIR, { recursive: true });
      const all = await readPropuesta(slug);
      all[id] = { id, tipo: p_tipo, clave: p_clave, estado, nota: str(p_nota, 1000), autor: str(p_autor, 80), updated_at: new Date().toISOString() };
      // Los comentarios de "Pedir cambios" se acumulan (no los pisa la siguiente respuesta)
      const nota = str(p_nota, 1000).trim();
      if (p_tipo === "review" && estado === "changes" && nota) {
        const n = Object.keys(all).filter((k) => k.startsWith("comment:")).length;
        if (n < 500) {
          const cid = `comment:${p_clave}:${String(Date.now()).padStart(14, "0")}`;
          all[cid] = { id: cid, tipo: "comment", clave: p_clave, estado: null, nota, autor: str(p_autor, 80), updated_at: new Date().toISOString() };
        }
      }
      await fs.writeFile(path.join(PROPUESTAS_DIR, `${slug}.json`), JSON.stringify(all, null, 2), "utf8");
    });
    res.status(204).end();
  } catch (e) {
    console.error("propuesta write error", slug, e);
    res.status(500).json({ error: "write_failed" });
  }
});

// Panel: ver o borrar las respuestas de una propuesta (p. ej. las de prueba)
app.get("/api/admin/propuestas/:slug", requireAuth, async (req, res) => {
  if (!propSlugOk(req.params.slug)) return res.status(404).json({ error: "propuesta no encontrada" });
  res.json(propRows(await readPropuesta(req.params.slug)));
});
app.delete("/api/admin/propuestas/:slug", requireAuth, async (req, res) => {
  const slug = req.params.slug;
  if (!propSlugOk(slug)) return res.status(404).json({ error: "propuesta no encontrada" });
  await propEnqueue(slug, async () => {
    await fs.mkdir(PROPUESTAS_DIR, { recursive: true });
    await fs.writeFile(path.join(PROPUESTAS_DIR, `${slug}.json`), "{}", "utf8");
  });
  res.json({ ok: true });
});

// Admin: upload a new video
app.post("/api/admin/videos", requireAuth, upload.single("file"), async (req, res) => {
  try {
    const { category, brand } = req.body || {};
    if (!req.file) return res.status(400).json({ error: "no_file" });
    if (!VALID_CATEGORIES.includes(category)) return res.status(400).json({ error: "bad_category" });

    const original = req.file.originalname || "video.mp4";
    let slug = slugify(original) + ".mp4";

    const list = await readCatalog();
    // ensure unique slug
    let i = 2;
    while (list.some((v) => v.storage_path === slug)) {
      slug = slugify(original) + "-" + i++ + ".mp4";
    }

    const destPath = path.join(MEDIA_DIR, slug);
    await fs.copyFile(req.file.path, destPath);
    await fs.unlink(req.file.path).catch(() => {});

    const aspect = await probeAspect(destPath);
    const thumbName = slug.replace(/\.mp4$/, ".jpg");
    await makeThumb(destPath, path.join(THUMB_DIR, thumbName)).catch(() => {});

    const maxOrder = list
      .filter((v) => v.category === category)
      .reduce((m, v) => Math.max(m, v.display_order ?? 0), -1);

    const entry = {
      id: slug,
      category,
      title: (brand || "").trim() || "Vídeo",
      client: CATEGORY_LABEL[category],
      storage_path: slug,
      thumbnail_path: `thumbs/${thumbName}`,
      aspect_ratio: aspect,
      display_order: maxOrder + 1,
      is_active: true,
      created_at: new Date().toISOString(),
      slot: null,
      media_type: "video",
    };
    list.push(entry);
    await writeCatalog(list);
    res.json(entry);
  } catch (e) {
    console.error("upload error", e);
    res.status(500).json({ error: "upload_failed" });
  }
});

// Admin: edit a video (category / brand / active / order)
app.patch("/api/admin/videos/:id", requireAuth, async (req, res) => {
  const list = await readCatalog();
  const idx = list.findIndex((v) => v.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "not_found" });
  const v = list[idx];
  const { category, brand, is_active, display_order } = req.body || {};
  if (category !== undefined) {
    if (!VALID_CATEGORIES.includes(category)) return res.status(400).json({ error: "bad_category" });
    v.category = category;
    v.client = CATEGORY_LABEL[category];
  }
  if (brand !== undefined) v.title = String(brand);
  if (is_active !== undefined) v.is_active = !!is_active;
  if (display_order !== undefined) v.display_order = Number(display_order);
  list[idx] = v;
  await writeCatalog(list);
  res.json(v);
});

// Admin: reorder within a category
app.put("/api/admin/videos/reorder", requireAuth, async (req, res) => {
  const { ids } = req.body || {};
  if (!Array.isArray(ids)) return res.status(400).json({ error: "bad_body" });
  const list = await readCatalog();
  ids.forEach((id, order) => {
    const v = list.find((x) => x.id === id);
    if (v) v.display_order = order;
  });
  await writeCatalog(list);
  res.json({ ok: true });
});

// Admin: delete a video (entry + files)
app.delete("/api/admin/videos/:id", requireAuth, async (req, res) => {
  const list = await readCatalog();
  const v = list.find((x) => x.id === req.params.id);
  if (!v) return res.status(404).json({ error: "not_found" });
  const next = list.filter((x) => x.id !== req.params.id);
  await writeCatalog(next);
  // free any hero slot that pointed to this video
  const hero = await readHero();
  let heroChanged = false;
  for (const k of Object.keys(hero)) {
    if (hero[k] === v.storage_path) { hero[k] = null; heroChanged = true; }
  }
  if (heroChanged) await writeHero(hero);
  // quitarlo también de los vídeos de servicios
  const svc = await readServices();
  let svcChanged = false;
  for (const k of Object.keys(svc)) {
    if (Array.isArray(svc[k]) && svc[k].includes(v.storage_path)) {
      svc[k] = svc[k].map((s) => (s === v.storage_path ? null : s));
      svcChanged = true;
    }
  }
  if (svcChanged) await writeServices(svc);
  // best-effort file cleanup
  if (v.storage_path) {
    await fs.unlink(path.join(MEDIA_DIR, v.storage_path)).catch(() => {});
  }
  if (v.thumbnail_path) {
    await fs.unlink(path.join(MEDIA_DIR, v.thumbnail_path)).catch(() => {});
  }
  res.json({ ok: true });
});

// Ensure dirs exist on boot
fss.mkdirSync(MEDIA_DIR, { recursive: true });
fss.mkdirSync(THUMB_DIR, { recursive: true });

// ─────────────────────────────────────────────────────────────────────────────
// PANEL DE POL (polmorera.es/panel): correo, tareas, editor, contratos y propuestas.
// La página deja órdenes aquí; el agente del PC de Pol (PANEL\agente.py) las recoge,
// las ejecuta con Claude Code y devuelve respuestas, previews y archivos.
// Datos: /data/panel/panel.json · Config (hash de la contraseña y token del agente):
// /data/panel/config.json · Subidas de Pol: /data/panel/subidas · Archivos para ver:
// /data/media/panel/<aleatorio>/ (media.polmorera.es/panel/...).
// ─────────────────────────────────────────────────────────────────────────────
import nodeCrypto from "node:crypto";

const PANEL_DIR = process.env.PANEL_DIR || path.join(path.dirname(HERO_PATH), "panel");
const PANEL_DATA = path.join(PANEL_DIR, "panel.json");
const PANEL_CONFIG = path.join(PANEL_DIR, "config.json");
const PANEL_SUBIDAS = path.join(PANEL_DIR, "subidas");
const PANEL_MEDIA = path.join(MEDIA_DIR, "panel");
const PANEL_AREAS = ["correo", "editor", "contrato", "propuesta", "general"];
const PANEL_ESTADOS = ["pendiente", "en_curso", "respondido", "error", "archivado"];
const panelUpload = multer({ dest: "/tmp/uploads", limits: { fileSize: 1024 * 1024 * 1024 } }); // previews/finales hasta 1 GB

const PANEL_TAREAS_INICIALES = [
  ["Vídeos Innovative (baterías)", "Innovative"],
  ["Vídeo Bezoya", "Bezoya"],
  ["Vídeo Daikin", "Daikin"],
  ["Propuesta Ecoembes", "Ecoembes"],
  ["Propuesta Reactiva", "Reactiva"],
  ["VSL Reclamamos tu Indemnización", "Reclamamos"],
  ["Resolución con Google Gemini", "Google Gemini"],
  ["Vídeos Ironhack", "Ironhack"],
  ["Dogfy corporativo 16:9", "Dogfy"],
  ["Wala diciembre (shooting 12/12)", "Wala"],
  ["Yoigo Seguros · Reel hogar + dispositivos", "Yoigo"],
  ["Vestadium orgánico · 3 conceptos", "Vestadium"],
];

let panelQueue = Promise.resolve();
const panelNow = () => new Date().toISOString();
const panelId = () => nodeCrypto.randomBytes(8).toString("hex");

async function panelRead() {
  try {
    const d = JSON.parse(await fs.readFile(PANEL_DATA, "utf8"));
    return { tareas: [], ordenes: [], resumen: null, latido: null, resueltos: {}, ...d };
  } catch {
    return {
      tareas: PANEL_TAREAS_INICIALES.map(([titulo, cliente], i) => ({
        id: panelId(), titulo, cliente, hecha: false, creada: panelNow(), orden: i,
      })),
      ordenes: [],
      resumen: null,
      latido: null,
      resueltos: {},
    };
  }
}
// Lee, cambia y guarda en cola (nunca dos escrituras a la vez)
function panelUpdate(fn) {
  const job = panelQueue.then(async () => {
    const d = await panelRead();
    const out = await fn(d);
    await fs.mkdir(PANEL_DIR, { recursive: true });
    const tmp = PANEL_DATA + ".tmp";
    await fs.writeFile(tmp, JSON.stringify(d, null, 1), "utf8");
    await fs.rename(tmp, PANEL_DATA);
    return out;
  });
  panelQueue = job.catch(() => {});
  return job;
}
async function panelConfig() {
  try { return JSON.parse(await fs.readFile(PANEL_CONFIG, "utf8")); } catch { return {}; }
}
function panelPassOk(cfg, pass) {
  if (!cfg.salt || !cfg.hash || typeof pass !== "string") return false;
  const h = nodeCrypto.scryptSync(pass, cfg.salt, 32);
  const want = Buffer.from(cfg.hash, "hex");
  return want.length === h.length && nodeCrypto.timingSafeEqual(h, want);
}

panelConfig().then((c) => { sesionesDesde = Math.max(SESIONES_DESDE, Number(c.sesiones_desde) || 0); });

// Freno a los intentos de contraseña (por IP): 8 fallos → 15 minutos fuera
const frenoPanel = makeFreno(8, 15);
app.post("/api/panel/login", async (req, res) => {
  const ip = clientIp(req);
  if (frenoPanel.bloqueado(ip)) return res.status(429).json({ error: "demasiados intentos, espera 15 minutos" });
  const cfg = await panelConfig();
  const pw = req.body?.password;
  const adminOk = adminPassOk(pw);
  if (!adminOk && !panelPassOk(cfg, pw)) {
    frenoPanel.fallo(ip);
    return res.status(401).json({ error: "contraseña incorrecta" });
  }
  frenoPanel.ok(ip);
  res.json({ token: jwt.sign({ role: "panel" }, JWT_SECRET, { expiresIn: "30d" }) });
});

function requirePanel(req, res, next) {
  const h = req.headers.authorization || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : null;
  try {
    const p = jwt.verify(token || "", JWT_SECRET);
    if (p.role !== "panel" || p.iat < sesionesDesde) throw new Error("rol");
    next();
  } catch {
    res.status(401).json({ error: "sesión caducada" });
  }
}
// Cambiar la contraseña general (web, panel y negocio). Hace falta la sesión abierta y, además,
// la contraseña actual o el código de 6 cifras. Cierra todas las demás sesiones.
app.post("/api/panel/cambiar-clave", requirePanel, async (req, res) => {
  const ip = clientIp(req);
  if (frenoPanel.bloqueado(ip)) return res.status(429).json({ error: "Demasiados intentos. Espera 15 minutos." });
  const { actual, codigo, nueva } = req.body || {};
  if (typeof nueva !== "string" || nueva.length < 10 || nueva.length > 200) return res.status(400).json({ error: "La nueva contraseña debe tener al menos 10 caracteres." });
  if (CLAVES_ANULADAS.some((c) => nueva.toLowerCase().includes(c))) return res.status(400).json({ error: "Esa contraseña no es segura. Elige otra." });
  const cfg = await panelConfig();
  if (!cfg.hash) return res.status(500).json({ error: "No se ha podido leer la configuración." });
  const claveOk = panelPassOk(cfg, actual);
  const usado = !claveOk && cfg.negocio_totp && codigo ? totpCheck(cfg.negocio_totp, codigo, cfg.negocio_totp_ultimo ?? -1) : -1;
  if (!claveOk && usado < 0) {
    frenoPanel.fallo(ip);
    return res.status(403).json({ error: codigo ? "El código no es correcto." : "La contraseña actual no es correcta." });
  }
  try {
    const salt = nodeCrypto.randomBytes(16).toString("hex");
    const desde = Math.floor(Date.now() / 1000);
    const c2 = { ...cfg, salt, hash: nodeCrypto.scryptSync(nueva, salt, 32).toString("hex"), sesiones_desde: desde, negocio_sv: (cfg.negocio_sv || 0) + 1 };
    if (usado >= 0) c2.negocio_totp_ultimo = usado;
    await fs.writeFile(PANEL_CONFIG + ".tmp", JSON.stringify(c2, null, 1));
    await fs.rename(PANEL_CONFIG + ".tmp", PANEL_CONFIG);
    sesionesDesde = Math.max(SESIONES_DESDE, desde);
  } catch (e) { console.error(e); return res.status(500).json({ error: "No se ha podido guardar. Tu contraseña sigue siendo la de antes." }); }
  frenoPanel.ok(ip);
  negLog(req, "contraseña_cambiada");
  res.json({ token: jwt.sign({ role: "panel" }, JWT_SECRET, { expiresIn: "30d" }) });
});
async function requireAgente(req, res, next) {
  const cfg = await panelConfig();
  const t = String(req.headers["x-agente"] || "");
  if (!cfg.agente || t.length !== cfg.agente.length ||
      !nodeCrypto.timingSafeEqual(Buffer.from(t), Buffer.from(cfg.agente))) {
    return res.status(401).json({ error: "agente no válido" });
  }
  next();
}

const panelOrdenVista = (o) => ({ ...o, mensajes: o.mensajes.slice(-60) });
// Clave estable de un correo del resumen (cuenta + remitente + asunto), para marcarlo como solucionado
const panelClaveMail = (cuenta, i) => nodeCrypto.createHash("sha1")
  .update([cuenta, i.de, i.asunto].map((x) => String(x || "").trim().toLowerCase()).join("|")).digest("hex").slice(0, 16);
function panelResumenVista(d) {
  if (!d.resumen) return null;
  const res = d.resueltos || {};
  return {
    ...d.resumen,
    cuentas: d.resumen.cuentas.map((c) => ({
      ...c,
      items: c.items.map((i) => {
        const clave = panelClaveMail(c.cuenta, i);
        return { ...i, clave, resuelto: !!res[clave], resuelto_en: res[clave]?.ts || null };
      }),
    })),
  };
}

app.post("/api/panel/correo/resuelto", requirePanel, async (req, res) => {
  const clave = String(req.body?.clave || "");
  if (!/^[a-f0-9]{16}$/.test(clave)) return res.status(400).json({ error: "clave no válida" });
  await panelUpdate((d) => {
    d.resueltos = d.resueltos || {};
    if (req.body?.resuelto) {
      let item = null;
      for (const c of d.resumen?.cuentas || []) for (const i of c.items) if (panelClaveMail(c.cuenta, i) === clave) item = i;
      d.resueltos[clave] = { ts: panelNow(), de: item?.de || "", asunto: item?.asunto || "" };
    } else delete d.resueltos[clave];
    // no guardar más de 500
    const ks = Object.keys(d.resueltos);
    if (ks.length > 500) for (const k of ks.slice(0, ks.length - 500)) delete d.resueltos[k];
  });
  res.json({ ok: true });
});

// ── Lado de Pol ──────────────────────────────────────────────────────────────
app.get("/api/panel/estado", requirePanel, async (_req, res) => {
  const d = await panelRead();
  res.set("Cache-Control", "no-store");
  res.json({
    tareas: d.tareas,
    resumen: panelResumenVista(d),
    latido: d.latido,
    ordenes: d.ordenes.filter((o) => o.estado !== "archivado").slice(-80).map(panelOrdenVista),
  });
});

app.post("/api/panel/tareas", requirePanel, async (req, res) => {
  const titulo = str(req.body?.titulo, 160).trim();
  if (!titulo) return res.status(400).json({ error: "falta el título" });
  const t = await panelUpdate((d) => {
    const t = { id: panelId(), titulo, cliente: str(req.body?.cliente, 60).trim(), hecha: false, creada: panelNow(), orden: d.tareas.length };
    d.tareas.push(t);
    return t;
  });
  res.json(t);
});
app.patch("/api/panel/tareas/:id", requirePanel, async (req, res) => {
  const t = await panelUpdate((d) => {
    const t = d.tareas.find((x) => x.id === req.params.id);
    if (!t) return null;
    if (typeof req.body?.hecha === "boolean") { t.hecha = req.body.hecha; t.hecha_en = t.hecha ? panelNow() : null; }
    if (typeof req.body?.titulo === "string" && req.body.titulo.trim()) t.titulo = str(req.body.titulo, 160).trim();
    if (typeof req.body?.cliente === "string") t.cliente = str(req.body.cliente, 60).trim();
    return t;
  });
  if (!t) return res.status(404).json({ error: "no existe" });
  res.json(t);
});
app.delete("/api/panel/tareas/:id", requirePanel, async (req, res) => {
  await panelUpdate((d) => { d.tareas = d.tareas.filter((x) => x.id !== req.params.id); });
  res.json({ ok: true });
});

// Orden nueva (con un archivo opcional: un contrato para revisar, un brief…)
app.post("/api/panel/ordenes", requirePanel, panelUpload.single("archivo"), async (req, res) => {
  const area = PANEL_AREAS.includes(req.body?.area) ? req.body.area : "general";
  const texto = str(req.body?.texto, 6000).trim();
  if (!texto && !req.file) return res.status(400).json({ error: "orden vacía" });
  const id = panelId();
  const archivos = [];
  try {
    if (req.file) {
      const nombre = path.basename(req.file.originalname || "archivo").replace(/[^\w.\-() ]+/g, "_").slice(0, 120);
      await fs.mkdir(path.join(PANEL_SUBIDAS, id), { recursive: true });
      await fs.copyFile(req.file.path, path.join(PANEL_SUBIDAS, id, nombre));
      archivos.push({ nombre, subida: true, bytes: req.file.size });
    }
  } finally {
    if (req.file) fs.unlink(req.file.path).catch(() => {});
  }
  const o = await panelUpdate((d) => {
    const o = {
      id, area, tipo: req.body?.tipo === "resumen" ? "resumen" : "orden",
      titulo: (texto || archivos[0]?.nombre || "Orden").split("\n")[0].slice(0, 90),
      estado: "pendiente", progreso: "", session_id: null,
      creada: panelNow(), actualizada: panelNow(),
      mensajes: [{ de: "pol", texto, archivos, ts: panelNow() }],
    };
    d.ordenes.push(o);
    // No guardar más de 300 órdenes
    if (d.ordenes.length > 300) d.ordenes = d.ordenes.slice(-300);
    return o;
  });
  res.json(o);
});

// Respuesta de Pol en un hilo (la misma conversación de Claude continúa)
app.post("/api/panel/ordenes/:id/mensaje", requirePanel, async (req, res) => {
  const texto = str(req.body?.texto, 6000).trim();
  if (!texto) return res.status(400).json({ error: "mensaje vacío" });
  const o = await panelUpdate((d) => {
    const o = d.ordenes.find((x) => x.id === req.params.id);
    if (!o) return null;
    o.mensajes.push({ de: "pol", texto, archivos: [], ts: panelNow() });
    if (o.estado !== "en_curso") o.estado = "pendiente";
    o.actualizada = panelNow();
    return o;
  });
  if (!o) return res.status(404).json({ error: "no existe" });
  res.json(o);
});
app.post("/api/panel/ordenes/:id/archivar", requirePanel, async (req, res) => {
  await panelUpdate((d) => {
    const o = d.ordenes.find((x) => x.id === req.params.id);
    if (o && o.estado !== "en_curso") { o.estado = "archivado"; o.actualizada = panelNow(); }
  });
  res.json({ ok: true });
});

// ── Lado del agente (PC de Pol) ─────────────────────────────────────────────
// Recoge la orden pendiente más antigua de las áreas que pide y la marca en curso
app.post("/api/panel/agente/siguiente", requireAgente, async (req, res) => {
  const areas = Array.isArray(req.body?.areas) ? req.body.areas.filter((a) => PANEL_AREAS.includes(a)) : PANEL_AREAS;
  const o = await panelUpdate((d) => {
    d.latido = { ts: panelNow(), info: str(req.body?.info, 200) };
    const o = d.ordenes.find((x) => x.estado === "pendiente" && areas.includes(x.area));
    if (!o) return null;
    o.estado = "en_curso";
    o.progreso = "Empezando…";
    o.n_reclamada = o.mensajes.length;
    o.actualizada = panelNow();
    return o;
  });
  res.json(o ? panelOrdenVista(o) : null);
});
app.post("/api/panel/agente/latido", requireAgente, async (req, res) => {
  await panelUpdate((d) => { d.latido = { ts: panelNow(), info: str(req.body?.info, 200) }; });
  res.json({ ok: true });
});
// Al arrancar el agente: lo que quedó a medias pasa a error (no se repite solo)
app.post("/api/panel/agente/arranque", requireAgente, async (_req, res) => {
  const n = await panelUpdate((d) => {
    let n = 0;
    for (const o of d.ordenes) if (o.estado === "en_curso") {
      o.estado = "error"; o.progreso = "";
      o.mensajes.push({ de: "claude", texto: "Se cortó (el PC o el agente se reinició). Si aún hace falta, contéstame aquí y lo retomo.", archivos: [], ts: panelNow() });
      n++;
    }
    d.latido = { ts: panelNow(), info: "arrancado" };
    return n;
  });
  res.json({ interrumpidas: n });
});
app.post("/api/panel/agente/ordenes/:id", requireAgente, async (req, res) => {
  const b = req.body || {};
  const o = await panelUpdate((d) => {
    const o = d.ordenes.find((x) => x.id === req.params.id);
    if (!o) return null;
    if (PANEL_ESTADOS.includes(b.estado)) o.estado = b.estado;
    if (typeof b.progreso === "string") o.progreso = str(b.progreso, 400);
    if (typeof b.session_id === "string") o.session_id = str(b.session_id, 80);
    if (typeof b.titulo === "string" && b.titulo.trim()) o.titulo = str(b.titulo, 90);
    if (b.mensaje && typeof b.mensaje.texto === "string") {
      const archivos = (Array.isArray(b.mensaje.archivos) ? b.mensaje.archivos : []).slice(0, 20).map((a) => ({
        nombre: str(a?.nombre, 160), url: str(a?.url, 400), tipo: str(a?.tipo, 40), bytes: Number(a?.bytes) || 0,
      }));
      // Va antes de los mensajes que Pol haya escrito mientras trabajaba
      const at = Math.min(o.n_reclamada ?? o.mensajes.length, o.mensajes.length);
      o.mensajes.splice(at, 0, { de: "claude", texto: str(b.mensaje.texto, 20000), archivos, ts: panelNow() });
      o.n_reclamada = at + 1;
    }
    o.actualizada = panelNow();
    // Si Pol escribió mientras trabajaba, vuelve a la cola
    if (b.estado === "respondido" && o.mensajes.slice(o.n_reclamada ?? o.mensajes.length).some((m) => m.de === "pol")) o.estado = "pendiente";
    return o;
  });
  if (!o) return res.status(404).json({ error: "no existe" });
  res.json(panelOrdenVista(o));
});
// Sube un archivo para enseñarlo en el panel (preview, PDF, imagen…)
app.post("/api/panel/agente/archivo", requireAgente, panelUpload.single("archivo"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "sin archivo" });
  try {
    const nombre = path.basename(req.file.originalname || "archivo").replace(/[^\w.\-()]+/g, "_").slice(0, 120);
    const dir = nodeCrypto.randomBytes(12).toString("hex");
    await fs.mkdir(path.join(PANEL_MEDIA, dir), { recursive: true });
    await fs.copyFile(req.file.path, path.join(PANEL_MEDIA, dir, nombre));
    res.json({ nombre, url: `${MEDIA_BASE}/panel/${dir}/${encodeURIComponent(nombre)}`, bytes: req.file.size });
  } catch (e) {
    console.error("panel archivo", e);
    res.status(500).json({ error: "no se pudo guardar" });
  } finally {
    fs.unlink(req.file.path).catch(() => {});
  }
});
// Descarga lo que Pol subió con una orden
app.get("/api/panel/agente/subida/:id/:nombre", requireAgente, async (req, res) => {
  if (!/^[a-f0-9]{16}$/.test(req.params.id)) return res.status(404).end();
  const p = path.join(PANEL_SUBIDAS, req.params.id, path.basename(req.params.nombre));
  if (!fss.existsSync(p)) return res.status(404).end();
  res.download(p);
});
app.post("/api/panel/agente/resumen", requireAgente, async (req, res) => {
  const r = req.body || {};
  await panelUpdate((d) => {
    d.resumen = {
      ts: panelNow(),
      cuentas: (Array.isArray(r.cuentas) ? r.cuentas : []).slice(0, 4).map((c) => ({
        cuenta: str(c?.cuenta, 80),
        items: (Array.isArray(c?.items) ? c.items : []).slice(0, 40).map((i) => ({
          de: str(i?.de, 120), asunto: str(i?.asunto, 200), resumen: str(i?.resumen, 600),
          fecha: str(i?.fecha, 40), urgente: !!i?.urgente, accion: str(i?.accion, 200),
        })),
      })),
      destacado: str(r.destacado, 1500),
      tareas_sugeridas: (Array.isArray(r.tareas_sugeridas) ? r.tareas_sugeridas : []).slice(0, 15).map((t) => ({
        titulo: str(t?.titulo, 160), cliente: str(t?.cliente, 60),
      })),
    };
  });
  res.json({ ok: true });
});
app.post("/api/panel/agente/tareas", requireAgente, async (req, res) => {
  const titulo = str(req.body?.titulo, 160).trim();
  if (!titulo) return res.status(400).json({ error: "falta el título" });
  const t = await panelUpdate((d) => {
    if (d.tareas.some((x) => !x.hecha && x.titulo.toLowerCase() === titulo.toLowerCase())) return null;
    const t = { id: panelId(), titulo, cliente: str(req.body?.cliente, 60).trim(), hecha: false, creada: panelNow(), orden: d.tareas.length, origen: "claude" };
    d.tareas.push(t);
    return t;
  });
  res.json(t || { ok: true, repetida: true });
});
app.get("/api/panel/agente/resueltos", requireAgente, async (_req, res) => {
  const d = await panelRead();
  res.json(Object.values(d.resueltos || {}).slice(-80).map((r) => ({ de: r.de, asunto: r.asunto })));
});
app.get("/api/panel/agente/tareas", requireAgente, async (_req, res) => {
  res.json((await panelRead()).tareas);
});

// ─────────────────────────────────────────────────────────────────────────────
// NEGOCIO (polmorera.es/panel/negocio): CRM de Pol — clientes, proyectos, facturas,
// gastos, contratos y derechos. Más protegido que el resto del panel:
//  · contraseña del panel + código de 6 cifras de la app del móvil (TOTP, RFC 6238)
//  · sesión de 12 h, con "cerrar todas las sesiones" (versión de sesión en config)
//  · los PDF viven en /data/negocio/docs (fuera de /data/media: nunca son públicos)
//    y solo se descargan con sesión
//  · registro de accesos en /data/negocio/accesos.log
// Datos: /data/negocio/negocio.json · Secreto TOTP y versión de sesión en
// /data/panel/config.json (negocio_totp, negocio_sv). El agente del PC (x-agente)
// puede dar de alta registros y subir PDF, y descargar una copia de seguridad.
// ─────────────────────────────────────────────────────────────────────────────
const NEG_DIR = process.env.NEGOCIO_DIR || path.join(path.dirname(HERO_PATH), "negocio");
const NEG_DATA = path.join(NEG_DIR, "negocio.json");
const NEG_DOCS = path.join(NEG_DIR, "docs");
const NEG_LOG = path.join(NEG_DIR, "accesos.log");
const NEG_COLS = {
  clientes: ["nombre", "tipo", "padre", "cif", "direccion", "pais", "contactos", "notas", "color"],
  proyectos: ["titulo", "cliente", "marca", "estado", "importe", "entrega", "piezas", "notas", "factura", "contrato", "ref", "email_para", "email_cc", "logo"],
  facturas: ["numero", "fecha", "cliente", "etiqueta", "concepto", "referencia", "base", "iva", "irpf", "total",
    "cobrada", "fecha_cobro", "proyecto", "doc", "rectificativa", "moneda_origen", "cantidad", "mencion", "archivo", "generada", "no_suma", "nota"],
  gastos: ["fecha", "proveedor", "concepto", "categoria", "total", "iva_pct", "doc", "ref", "nota"],
  contratos: ["titulo", "cliente", "proyecto", "fecha", "derechos_desde", "derechos_hasta", "derechos_txt", "canales", "importe", "firmado", "doc", "notas", "ref"],
};
const NEG_ESTADOS = ["propuesta", "confirmado", "produccion", "entregado", "facturado", "cobrado", "perdido"];
const negUpload = multer({ dest: "/tmp/uploads", limits: { fileSize: 25 * 1024 * 1024 } });
let negQueue = Promise.resolve();

async function negRead() {
  try {
    const d = JSON.parse(await fs.readFile(NEG_DATA, "utf8"));
    for (const c of Object.keys(NEG_COLS)) if (!Array.isArray(d[c])) d[c] = [];
    if (!d.docs || typeof d.docs !== "object") d.docs = {};
    if (!Array.isArray(d.borradores)) d.borradores = [];
    if (!d.logos || typeof d.logos !== "object") d.logos = {};
    if (!d.ajustes || typeof d.ajustes !== "object") d.ajustes = {};
    return d;
  } catch {
    return { clientes: [], proyectos: [], facturas: [], gastos: [], contratos: [], docs: {}, borradores: [], logos: {}, ajustes: {} };
  }
}
function negUpdate(fn) {
  const job = negQueue.then(async () => {
    const d = await negRead();
    const out = await fn(d);
    await fs.mkdir(NEG_DIR, { recursive: true });
    const tmp = NEG_DATA + ".tmp";
    await fs.writeFile(tmp, JSON.stringify(d, null, 1), "utf8");
    await fs.rename(tmp, NEG_DATA);
    return out;
  });
  negQueue = job.catch(() => {});
  return job;
}
async function negLog(req, evento) {
  try {
    await fs.mkdir(NEG_DIR, { recursive: true });
    const ua = String(req.headers["user-agent"] || "").slice(0, 120).replace(/[\r\n\t]/g, " ");
    await fs.appendFile(NEG_LOG, `${new Date().toISOString()}\t${clientIp(req)}\t${evento}\t${ua}\n`);
  } catch {}
}
// Limpia un registro: solo los campos permitidos y con tipos sensatos
function negLimpia(col, body, previo = {}) {
  const out = { ...previo };
  for (const k of NEG_COLS[col]) {
    if (!(k in (body || {}))) continue;
    const v = body[k];
    if (v === null) { out[k] = null; continue; }
    if (k === "contactos") {
      out[k] = (Array.isArray(v) ? v : []).slice(0, 20).map((c) => ({
        nombre: str(c?.nombre, 120), email: str(c?.email, 160), tel: str(c?.tel, 40), rol: str(c?.rol, 80),
      }));
    } else if (["importe", "base", "iva", "irpf", "total", "iva_pct", "piezas", "cantidad"].includes(k)) {
      const n = Number(v); out[k] = Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
    } else if (["cobrada", "rectificativa", "generada", "no_suma", "firmado"].includes(k)) {
      out[k] = !!v;
    } else {
      out[k] = str(v, k === "notas" || k === "concepto" ? 4000 : 300);
    }
  }
  if (col === "proyectos" && out.estado && !NEG_ESTADOS.includes(out.estado)) out.estado = "propuesta";
  return out;
}

// ── TOTP (Google Authenticator, Authy…) sin dependencias ─────────────────────
function b32decode(s) {
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const ch of String(s).replace(/=+$/, "").toUpperCase().replace(/\s/g, "")) {
    const i = A.indexOf(ch); if (i < 0) continue; bits += i.toString(2).padStart(5, "0");
  }
  const out = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(out);
}
function totpAt(secret, counter) {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const h = nodeCryptoTop.createHmac("sha1", b32decode(secret)).update(buf).digest();
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1e6).padStart(6, "0");
}
// Devuelve el contador usado (para no aceptar el mismo código dos veces) o -1
function totpCheck(secret, code, ultimo = -1) {
  if (!secret || !/^\d{6}$/.test(String(code || ""))) return -1;
  const now = Math.floor(Date.now() / 30000);
  for (const d of [0, -1, 1]) {
    const c = now + d;
    if (c > ultimo && igualSeguro(totpAt(secret, c), String(code))) return c;
  }
  return -1;
}

const frenoNegocio = makeFreno(5, 30);
app.post("/api/negocio/login", async (req, res) => {
  const ip = clientIp(req);
  if (frenoNegocio.bloqueado(ip)) { negLog(req, "bloqueado"); return res.status(429).json({ error: "Demasiados intentos. Espera 30 minutos." }); }
  const cfg = await panelConfig();
  if (!cfg.negocio_totp) return res.status(503).json({ error: "Falta activar la doble verificación." });
  const passOk = adminPassOk(req.body?.password) || panelPassOk(cfg, req.body?.password);
  const usado = passOk ? totpCheck(cfg.negocio_totp, req.body?.codigo, cfg.negocio_totp_ultimo ?? -1) : -1;
  if (!passOk || usado < 0) {
    frenoNegocio.fallo(ip);
    negLog(req, passOk ? "codigo_incorrecto" : "contraseña_incorrecta");
    return res.status(401).json({ error: "Contraseña o código incorrectos." });
  }
  frenoNegocio.ok(ip);
  // Guarda el último código usado (no se puede reutilizar)
  try {
    const c2 = await panelConfig(); c2.negocio_totp_ultimo = usado;
    await fs.writeFile(PANEL_CONFIG + ".tmp", JSON.stringify(c2, null, 1)); await fs.rename(PANEL_CONFIG + ".tmp", PANEL_CONFIG);
  } catch {}
  negLog(req, "entrada");
  res.json({ token: jwt.sign({ role: "negocio", sv: cfg.negocio_sv || 0 }, JWT_SECRET, { expiresIn: "12h" }) });
});
async function requireNegocio(req, res, next) {
  const h = req.headers.authorization || "";
  try {
    const p = jwt.verify(h.startsWith("Bearer ") ? h.slice(7) : "", JWT_SECRET);
    const cfg = await panelConfig();
    if (p.role !== "negocio" || (p.sv || 0) !== (cfg.negocio_sv || 0)) throw new Error("x");
    res.setHeader("Cache-Control", "no-store");
    next();
  } catch {
    res.status(401).json({ error: "sesión caducada" });
  }
}
app.post("/api/negocio/cerrar-sesiones", requireNegocio, async (req, res) => {
  const cfg = await panelConfig();
  cfg.negocio_sv = (cfg.negocio_sv || 0) + 1;
  await fs.writeFile(PANEL_CONFIG + ".tmp", JSON.stringify(cfg, null, 1)); await fs.rename(PANEL_CONFIG + ".tmp", PANEL_CONFIG);
  negLog(req, "cerrar_todas");
  res.json({ ok: true });
});
app.get("/api/negocio/datos", requireNegocio, async (_req, res) => res.json(await negRead()));
app.get("/api/negocio/accesos", requireNegocio, async (_req, res) => {
  try {
    const t = await fs.readFile(NEG_LOG, "utf8");
    res.json(t.trim().split("\n").slice(-40).reverse().map((l) => { const [ts, ip, ev] = l.split("\t"); return { ts, ip, ev }; }));
  } catch { res.json([]); }
});

// Alta, cambio y borrado de cualquier colección
async function negGuardar(col, id, body) {
  return negUpdate((d) => {
    if (id) {
      const i = d[col].findIndex((x) => x.id === id);
      if (i < 0) return null;
      d[col][i] = { ...negLimpia(col, body, d[col][i]), id, cambiado: panelNow() };
      return d[col][i];
    }
    const nuevo = { ...negLimpia(col, body), id: panelId(), creado: panelNow() };
    d[col].push(nuevo);
    return nuevo;
  });
}
// ── Generar factura desde el panel (mismo diseño que la plantilla de Excel de Pol) ─────
// Los datos del emisor (nombre, NIF, dirección, banco, IBAN) NO están en el código (el repo
// es público): se leen de /data/negocio/emisor.json en el servidor.
const NEG_EMISOR = path.join(NEG_DIR, "emisor.json");
const fmtEs = (n) => (Math.round((Number(n) || 0) * 100) / 100).toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" });
function nombreArchivoFactura(num, etiqueta) {
  const e = String(etiqueta || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "");
  return `Factura${num}_${e || "Cliente"}.pdf`;
}
function pdfFactura(f, emisor, clienteBloque) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: [975.74, 1380.39], margin: 0, info: { Title: `Factura ${f.numero}`, Author: emisor.nombre } });
    const chunks = [];
    doc.on("data", (c) => chunks.push(c)); doc.on("end", () => resolve(Buffer.concat(chunks))); doc.on("error", reject);
    // Calcado de los PDF que salen de «PLANTILLA FACTURA.xlsx»: mismas coordenadas (y = línea base del texto)
    const AZUL = "#B4C6E7", AZUL2 = "#D9E1F2", GRIS = "#222222";
    const R = "Helvetica", B = "Helvetica-Bold";
    const ancho = (t, o) => doc.font(o.b ? B : R).fontSize(o.s || 11).widthOfString(t);
    // al: "i" izquierda (x = borde izquierdo) · "d" derecha (x = borde derecho) · "c" centro (x = centro)
    const txt = (t, x, y, o = {}) => {
      t = String(t ?? ""); let s = o.s || 11;
      if (o.max) while (s > (o.min || 8) && ancho(t, { ...o, s }) > o.max) s -= 0.25;
      const w = ancho(t, { ...o, s });
      doc.fillColor(o.c || "#000").text(t, o.al === "d" ? x - w : o.al === "c" ? x - w / 2 : x, y, { lineBreak: false, baseline: "alphabetic" });
    };
    const box = (x, y, w, h, fill) => { if (fill) doc.rect(x, y, w, h).fill(fill); doc.lineWidth(1).strokeColor("#000").rect(x, y, w, h).stroke(); };
    // Un texto largo se parte en líneas (cada una ocupa una fila de la tabla)
    const partir = (t, max, o) => {
      const out = []; let l = "";
      for (const p of String(t || "").split(/\s+/).filter(Boolean)) { const n = l ? l + " " + p : p; if (l && ancho(n, o) > max) { out.push(l); l = p; } else l = n; }
      if (l) out.push(l); return out;
    };
    // Cabecera
    doc.rect(64.35, 122.58, 385.06, 58.23).fill(AZUL);
    txt(emisor.nombre, 257.25, 157.8, { b: true, s: 18.1, al: "c" });
    txt("F A C T U R A", 879.6, 162.9, { b: true, s: 20.1, al: "d" });
    // Emisor
    txt(`CIF/ NIF: ${emisor.nif}`, 66.7, 208.9, { b: true, s: 12 });
    (emisor.direccion || []).forEach((l, i) => txt(l, 66.7, 228 + i * 16.9, { s: 12 }));
    // Cliente (derecha)
    clienteBloque.forEach((l, i) => txt(l.t, 897.2, 244.6 + i * 14.6, { b: l.b, s: 12, c: GRIS, al: "d", max: 440 }));
    // Tabla pequeña: fecha / nº / cliente
    box(64.35, 388.2, 350.4, 20.3, AZUL2); box(64.35, 408.5, 350.4, 24.1);
    [153, 241.1].forEach((x) => doc.moveTo(x, 388.2).lineTo(x, 432.6).stroke());
    [["Fecha", 109.3], ["Nº Factura", 197.95], ["Cliente", 328.65]].forEach(([h, x]) => txt(h, x, 402, { b: true, s: 10, al: "c" }));
    const [y4, m4, d4] = f.fecha.split("-");
    txt(`${d4}/${m4}/${y4}`, 109.45, 424, { s: 10, al: "c" });
    txt(f.numero, 197.85, 424.2, { al: "c" });
    txt(f.etiqueta, 243.4, 424, { s: 10, max: 168, min: 6.5 });
    // Tabla de conceptos
    const X = [64.35, 489.5, 552, 615, 728.5, 899.6];
    box(64.35, 472.8, 835.2, 18.1, AZUL2);
    box(64.35, 490.9, 835.2, 266.3);
    box(64.35, 757.2, 835.2, 15.6);
    X.slice(1, -1).forEach((x) => doc.moveTo(x, 472.8).lineTo(x, 772.8).stroke());
    [["CONCEPTO / DESCRIPCIÓN", 277.35], ["CANTIDAD", 521.25], ["BASE", 584.35], ["IVA", 672.7], ["IMPORTE TOTAL", 814.45]].forEach(([h, x]) => txt(h, x, 485.4, { b: true, s: 10, al: "c" }));
    const fila = (i) => 504.3 + i * 19.085;
    const conc = [...partir(f.concepto, 415, {}), ...partir(f.referencia ? "Ref.: " + f.referencia : "", 415, {})].slice(0, 14);
    conc.forEach((t, i) => txt(t, 277.3, fila(i) - 0.4, { al: "c", max: 418 }));
    // Importes: los ceros se ven como un guion, igual que en la plantilla
    const imp = (v, i, xNum, xGuion, y, o = {}) => txt(v ? fmtEs(v) : "-", v ? xNum : xGuion, y, { ...o, al: "d" });
    for (let i = 0; i < 14; i++) {
      if (i === 0) { txt(String(f.cantidad), 521.35, fila(0), { al: "c" }); imp(f.base, 0, 609.6, 597, fila(0), { max: 55 }); }
      imp(i ? 0 : f.iva, i, 722.9, 710.6, fila(i)); imp(i ? 0 : f.base + f.iva, i, 893.7, 881.4, fila(i));
    }
    txt("TOTAL", 277.3, 768.7, { b: true, al: "c" });
    txt(String(f.cantidad), 521.35, 769.1, { b: true, al: "c" });
    imp(f.base, 0, 609.6, 597, 769.1, { b: true, max: 55 }); imp(f.iva, 0, 722.9, 710.6, 769.1, { b: true }); imp(f.base + f.iva, 0, 893.7, 881.4, 769.1, { b: true });
    // Pago
    [["Forma de pago:", emisor.forma_pago || "Transferencia"], ["Banco:", emisor.banco], ["IBAN:", emisor.iban]].forEach(([k, v], i) => {
      txt(k, 66.3, 823.6 + i * 27.15, { b: true, s: 10 }); txt(v, 155.2, 823.6 + i * 27.15, { s: 10 });
    });
    // Totales
    [["Base Imponible", f.base], ["IVA", f.iva], ["IRPF", f.irpf], ["Total factura (Eur)", f.total]].forEach(([k, v], i) => {
      const yy = 823.8 + i * 27.15, b = i === 3;
      txt(k, 617.4, yy, { b });
      if (v) txt(fmtEs(v) + " €", 893.7, yy, { b, al: "d" }); else { txt("-", 872.2, yy, { al: "d" }); txt("€", 893.7, yy, { al: "d" }); }
      if (i === 2 && v) txt("-", 730.8, yy);
      doc.lineWidth(1).strokeColor("#000").moveTo(615, yy + 4.3).lineTo(899.6, yy + 4.3).stroke();
    });
    if (f.mencion) doc.font(R).fontSize(10).fillColor("#000").text(f.mencion, 66.3, 1035, { width: 830 });
    doc.rect(64.35, 1168.1, 835.23, 13.77).fill(AZUL);
    doc.end();
  });
}
async function generarFactura(req, res) {
  try {
    let emisor;
    try { emisor = JSON.parse(await fs.readFile(NEG_EMISOR, "utf8")); } catch { return res.status(500).json({ error: "Faltan los datos del emisor en el servidor." }); }
    const b = req.body || {};
    const datos = await negRead();
    const cliente = datos.clientes.find((c) => c.id === b.cliente);
    if (!cliente) return res.status(400).json({ error: "Elige un cliente." });
    const fiscal = cliente.padre ? (datos.clientes.find((c) => c.id === cliente.padre) || cliente) : cliente;
    const concepto = str(b.concepto, 160).trim(), referencia = str(b.referencia, 160).trim().replace(/^ref\.?\s*:\s*/i, "");
    if (!concepto) return res.status(400).json({ error: "Falta el concepto." });
    if (!referencia) return res.status(400).json({ error: "Falta la referencia (OC, contrato o campaña)." });
    const base = Math.round((Number(b.base) || 0) * 100) / 100;
    if (!(base > 0)) return res.status(400).json({ error: "Falta el importe." });
    const ivaPct = Number(b.iva_pct ?? 21), irpfPct = Number(b.irpf_pct ?? 15);
    const iva = Math.round(base * ivaPct) / 100, irpf = Math.round(base * irpfPct) / 100;
    const fecha = /^\d{4}-\d{2}-\d{2}$/.test(b.fecha || "") ? b.fecha : new Date().toISOString().slice(0, 10);
    const etiqueta = str(b.etiqueta, 80).trim() || (cliente.padre ? `${cliente.nombre} x ${fiscal.nombre}` : cliente.nombre);
    const bloque = [{ t: fiscal.nombre, b: true }, ...String(fiscal.direccion || "").split("\n").map((t) => t.trim()).filter(Boolean).map((t) => ({ t }))];
    // Etiqueta del número fiscal: CIF en España, VAT si empieza por el país (IE…, PL…), «Company Number» si es solo un número
    const rotulo = /[:]|^(CIF|NIF|VAT)/i.test(fiscal.cif || "") ? "" : (fiscal.pais || "España") === "España" ? "CIF: " : /^[A-Z]{2}[ -]?\w/.test(fiscal.cif || "") ? "VAT: " : /^\d+$/.test(fiscal.cif || "") ? "Company Number: " : "";
    if (fiscal.cif) bloque.push({ t: rotulo + fiscal.cif, b: true });
    const oc = (referencia.match(/\bAOC\d+\b/) || [])[0];
    if (oc) bloque.push({ t: oc, b: true });
    // Número: el siguiente al mayor que exista (nunca se reutiliza), reservado dentro de la cola
    const factura = await negUpdate(async (d) => {
      const max = d.facturas.filter((x) => !x.rectificativa).reduce((m, x) => Math.max(m, parseInt(x.numero, 10) || 0), 0);
      const numero = String(max + 1).padStart(3, "0");
      const f = { numero, fecha, cliente: cliente.id, etiqueta, concepto, referencia, cantidad: Math.max(1, parseInt(b.cantidad, 10) || 1),
        base, iva, irpf, total: Math.round((base + iva - irpf) * 100) / 100,
        mencion: str(b.mencion, 400).trim() };
      const pdf = await pdfFactura(f, emisor, bloque);
      const id = nodeCryptoTop.randomBytes(12).toString("hex");
      await fs.mkdir(NEG_DOCS, { recursive: true });
      await fs.writeFile(path.join(NEG_DOCS, id), pdf);
      const archivo = nombreArchivoFactura(numero, etiqueta);
      d.docs[id] = { nombre: archivo, size: pdf.length, subido: panelNow() };
      const reg = { ...negLimpia("facturas", { ...f, doc: id, cobrada: false, archivo, generada: true, proyecto: b.proyecto || "" }), id: panelId(), creado: panelNow(), copia: { estado: "pendiente", pedido: panelNow() } };
      d.facturas.push(reg);
      if (b.proyecto) { const p = d.proyectos.find((x) => x.id === b.proyecto); if (p) { p.factura = reg.id; if (["entregado", "produccion", "confirmado"].includes(p.estado)) p.estado = "facturado"; } }
      return reg;
    });
    negLog(req, `generar_factura ${factura.numero}`);
    res.json(factura);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "No se ha podido generar: " + e.message });
  }
}
app.post("/api/negocio/generar-factura", requireNegocio, generarFactura);
app.post("/api/negocio/agente/generar-factura", requireAgente, generarFactura);

// ── Borradores de correo ─────────────────────────────────────────────────────
// El panel NO envía correos: deja aquí la petición y el agente del PC crea el
// borrador (con los PDF adjuntos) en la carpeta Borradores de hello@polmorera.es.
const EMAIL_OK = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]{2,}$/;
const listaEmails = (v) => [...new Set((Array.isArray(v) ? v : String(v || "").split(/[,;\s]+/)).map((e) => String(e).trim()).filter(Boolean))].slice(0, 10);
app.post("/api/negocio/borradores", requireNegocio, async (req, res) => {
  const b = req.body || {};
  const para = listaEmails(b.para), cc = listaEmails(b.cc);
  const malo = [...para, ...cc].find((e) => !EMAIL_OK.test(e));
  if (!para.length) return res.status(400).json({ error: "Falta el correo del destinatario." });
  if (malo) return res.status(400).json({ error: `Este correo no es válido: ${malo.slice(0, 80)}` });
  const asunto = str(b.asunto, 200).replace(/[\r\n]+/g, " ").trim();
  if (!asunto) return res.status(400).json({ error: "Falta el asunto." });
  const out = await negUpdate((d) => {
    const ids = (Array.isArray(b.facturas) ? b.facturas : []).slice(0, 80).map(String);
    const facturas = d.facturas.filter((f) => ids.includes(f.id) && f.doc);
    if (!facturas.length || facturas.length !== new Set(ids).size) return { error: "Elige facturas que tengan PDF." };
    const reg = { id: panelId(), creado: panelNow(), estado: "pendiente", para, cc, asunto, texto: str(b.texto, 6000), facturas: facturas.map((f) => f.id), proyecto: str(b.proyecto, 60) };
    if (/^\d{4}-\d{2}$/.test(b.mes || "")) { reg.mes = b.mes; d.ajustes.gestor = { ...(d.ajustes.gestor || {}), email: para.join(", "), cc: cc.join(", ") }; }
    d.borradores = [...d.borradores, reg].slice(-300);
    // Recuerda el destinatario para la próxima vez
    const p = d.proyectos.find((x) => x.id === reg.proyecto);
    if (p) { p.email_para = para.join(", "); p.email_cc = cc.join(", "); }
    return reg;
  });
  if (out.error) return res.status(400).json(out);
  negLog(req, `borrador ${out.facturas.length} facturas`);
  res.json(out);
});
app.get("/api/negocio/borradores/:id", requireNegocio, async (req, res) => {
  const b = (await negRead()).borradores.find((x) => x.id === req.params.id);
  b ? res.json(b) : res.status(404).json({ error: "no existe" });
});
app.get("/api/negocio/agente/borradores", requireAgente, async (_req, res) => {
  const d = await negRead();
  res.json(d.borradores.filter((b) => b.estado === "pendiente").map((b) => ({
    ...b, adjuntos: b.facturas.map((id) => d.facturas.find((f) => f.id === id)).filter((f) => f?.doc).map((f) => ({ doc: f.doc, nombre: f.archivo || d.docs[f.doc]?.nombre || `Factura${f.numero}.pdf` })),
  })));
});
app.post("/api/negocio/agente/borradores/:id", requireAgente, async (req, res) => {
  const ok = await negUpdate((d) => {
    const b = d.borradores.find((x) => x.id === req.params.id); if (!b) return false;
    b.estado = req.body?.estado === "hecho" ? "hecho" : "error"; b.error = str(req.body?.error, 300); b.hecho = panelNow();
    return true;
  });
  res.status(ok ? 200 : 404).json({ ok });
});

// ── Copia de cada factura en el ordenador de Pol y en su Drive (la hace el agente del PC) ──
app.post("/api/negocio/facturas/:id/guardar", requireNegocio, async (req, res) => {
  const r = await negUpdate((d) => {
    const f = d.facturas.find((x) => x.id === req.params.id && x.doc); if (!f) return null;
    f.copia = { estado: "pendiente", pedido: panelNow() }; return f;
  });
  r ? res.json(r) : res.status(404).json({ error: "Esta factura no tiene PDF." });
});
app.get("/api/negocio/facturas/:id", requireNegocio, async (req, res) => {
  const f = (await negRead()).facturas.find((x) => x.id === req.params.id);
  f ? res.json(f) : res.status(404).json({ error: "no existe" });
});
// «sin_drive» = guardada en el ordenador, pero Drive aún no está conectado: se reintenta sola
app.get("/api/negocio/agente/copias", requireAgente, async (_req, res) => {
  const d = await negRead();
  res.json(d.facturas.filter((f) => f.doc && ["pendiente", "sin_drive"].includes(f.copia?.estado)).map((f) => ({
    id: f.id, numero: f.numero, fecha: f.fecha, rectificativa: !!f.rectificativa, doc: f.doc, estado: f.copia.estado, pedido: f.copia.pedido,
    nombre: f.archivo || d.docs[f.doc]?.nombre || `Factura${f.numero}.pdf`,
  })));
});
app.post("/api/negocio/agente/copias/:id", requireAgente, async (req, res) => {
  const b = req.body || {};
  const ok = await negUpdate((d) => {
    const f = d.facturas.find((x) => x.id === req.params.id); if (!f) return false;
    f.copia = { pedido: f.copia?.pedido, estado: ["hecho", "sin_drive", "error"].includes(b.estado) ? b.estado : "error", carpeta: str(b.carpeta, 120), error: str(b.error, 300), hecho: panelNow() };
    return true;
  });
  res.status(ok ? 200 : 404).json({ ok });
});
app.post("/api/negocio/agente/ajustes", requireAgente, async (req, res) => {
  const g = req.body?.gestor || {};
  await negUpdate((d) => { d.ajustes.gestor = { nombre: str(g.nombre, 80), email: str(g.email, 200), cc: str(g.cc, 200) }; });
  res.json({ ok: true });
});

// ── Logos de los proyectos (imagen pequeña guardada en los datos privados) ───
async function guardarLogo(req, res) {
  const data = String(req.body?.data || "");
  if (data.length > 80000 || !/^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(data)) return res.status(400).json({ error: "El logo no es una imagen válida." });
  const id = nodeCryptoTop.createHash("sha256").update(data).digest("hex").slice(0, 16);
  await negUpdate((d) => { d.logos[id] = data; });
  res.json({ id });
}
app.post("/api/negocio/logos", requireNegocio, guardarLogo);
app.post("/api/negocio/agente/logos", requireAgente, guardarLogo);

app.post("/api/negocio/:col", requireNegocio, async (req, res) => {
  if (!NEG_COLS[req.params.col]) return res.status(404).end();
  res.json(await negGuardar(req.params.col, null, req.body));
});
app.put("/api/negocio/:col/:id", requireNegocio, async (req, res) => {
  if (!NEG_COLS[req.params.col]) return res.status(404).end();
  const r = await negGuardar(req.params.col, req.params.id, req.body);
  r ? res.json(r) : res.status(404).json({ error: "no existe" });
});
app.delete("/api/negocio/:col/:id", requireNegocio, async (req, res) => {
  const col = req.params.col;
  if (!NEG_COLS[col]) return res.status(404).end();
  const ok = await negUpdate((d) => { const n = d[col].length; d[col] = d[col].filter((x) => x.id !== req.params.id);
    // Al borrar un proyecto, sus facturas y contratos se quedan sueltos (no se borran)
    if (col === "proyectos") for (const x of [...d.facturas, ...d.contratos]) if (x.proyecto === req.params.id) x.proyecto = "";
    return d[col].length < n; });
  negLog(req, `borrar_${col}`);
  res.json({ ok });
});

// PDF: se guardan con id aleatorio; el nombre original solo en negocio.json
async function negGuardarDoc(file) {
  if (!file) throw new Error("sin archivo");
  const okTipo = /\.(pdf|png|jpe?g|docx?|xlsx?)$/i.test(file.originalname || "");
  if (!okTipo) { await fs.rm(file.path, { force: true }); throw new Error("tipo no permitido"); }
  const id = nodeCryptoTop.randomBytes(12).toString("hex");
  await fs.mkdir(NEG_DOCS, { recursive: true });
  await fs.copyFile(file.path, path.join(NEG_DOCS, id));
  await fs.rm(file.path, { force: true });
  const nombre = str(Buffer.from(file.originalname, "latin1").toString("utf8"), 200);
  await negUpdate((d) => { d.docs[id] = { nombre, size: file.size, subido: panelNow() }; });
  return { id, nombre };
}
app.post("/api/negocio-docs", requireNegocio, negUpload.single("archivo"), async (req, res) => {
  try { res.json(await negGuardarDoc(req.file)); } catch (e) { res.status(400).json({ error: e.message }); }
});
app.get("/api/negocio-docs/:id", requireNegocio, async (req, res) => {
  if (!/^[a-f0-9]{24}$/.test(req.params.id)) return res.status(404).end();
  const d = await negRead();
  const meta = d.docs[req.params.id];
  const p = path.join(NEG_DOCS, req.params.id);
  if (!meta || !fss.existsSync(p)) return res.status(404).end();
  negLog(req, `ver_doc ${meta.nombre}`);
  const pdf = /\.pdf$/i.test(meta.nombre);
  res.setHeader("Content-Type", pdf ? "application/pdf" : "application/octet-stream");
  res.setHeader("Content-Disposition", `${pdf ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(meta.nombre)}`);
  fss.createReadStream(p).pipe(res);
});

// ── Agente del PC: alta/actualización por clave natural, subida de PDF y copia ─
app.post("/api/negocio/agente/upsert", requireAgente, async (req, res) => {
  const { col, clave, item } = req.body || {};
  if (!NEG_COLS[col] || !item) return res.status(400).json({ error: "col/item" });
  const r = await negUpdate((d) => {
    const i = clave ? d[col].findIndex((x) => String(x[clave] ?? "") === String(item[clave] ?? "") && item[clave] != null) : -1;
    if (i >= 0) { d[col][i] = { ...negLimpia(col, item, d[col][i]), cambiado: panelNow() }; return d[col][i]; }
    const n = { ...negLimpia(col, item), id: panelId(), creado: panelNow() }; d[col].push(n); return n;
  });
  res.json(r);
});
app.post("/api/negocio/agente/doc", requireAgente, negUpload.single("archivo"), async (req, res) => {
  try { res.json(await negGuardarDoc(req.file)); } catch (e) { res.status(400).json({ error: e.message }); }
});
app.get("/api/negocio/agente/copia", requireAgente, async (_req, res) => res.json(await negRead()));
app.get("/api/negocio/agente/doc/:id", requireAgente, async (req, res) => {
  if (!/^[a-f0-9]{24}$/.test(req.params.id)) return res.status(404).end();
  const p = path.join(NEG_DOCS, req.params.id);
  if (!fss.existsSync(p)) return res.status(404).end();
  res.download(p, req.params.id);
});

app.listen(PORT, () => console.log(`API on :${PORT}`));
