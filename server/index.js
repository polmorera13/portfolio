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
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "polmorera13";
const JWT_SECRET = process.env.JWT_SECRET || "change-me";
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
    jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: "bad_token" });
  }
}

// ── Routes ────────────────────────────────────────────────────────────────────
app.get("/api/health", (_req, res) => res.json({ ok: true }));

app.post("/api/login", (req, res) => {
  const { password } = req.body || {};
  if (password !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: "invalid" });
  }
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

// Freno a los intentos de contraseña (por IP): 8 fallos → 15 minutos fuera
const panelFallos = new Map();
app.post("/api/panel/login", async (req, res) => {
  const ip = String(req.headers["x-forwarded-for"] || req.ip || "").split(",")[0].trim();
  const f = panelFallos.get(ip) || { n: 0, hasta: 0 };
  if (f.hasta > Date.now()) return res.status(429).json({ error: "demasiados intentos, espera 15 minutos" });
  const cfg = await panelConfig();
  const pw = req.body?.password;
  const adminOk = typeof pw === "string" && pw.length > 0 && pw === ADMIN_PASSWORD;
  if (!adminOk && !panelPassOk(cfg, pw)) {
    f.n += 1;
    if (f.n >= 8) { f.n = 0; f.hasta = Date.now() + 15 * 60 * 1000; }
    panelFallos.set(ip, f);
    return res.status(401).json({ error: "contraseña incorrecta" });
  }
  panelFallos.delete(ip);
  res.json({ token: jwt.sign({ role: "panel" }, JWT_SECRET, { expiresIn: "30d" }) });
});

function requirePanel(req, res, next) {
  const h = req.headers.authorization || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : null;
  try {
    const p = jwt.verify(token || "", JWT_SECRET);
    if (p.role !== "panel") throw new Error("rol");
    next();
  } catch {
    res.status(401).json({ error: "sesión caducada" });
  }
}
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

app.listen(PORT, () => console.log(`API on :${PORT}`));
