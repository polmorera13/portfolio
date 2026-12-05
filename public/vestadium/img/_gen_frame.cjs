/*
 * Storyboard 9:16 (540×960) estilo "frame de vídeo":
 *  - Foto grande llenando todo el encuadre (object-fit cover).
 *  - Barra inferior oscura con el subtítulo (como si fuera un subtítulo quemado).
 *  - Etiqueta arriba a la izquierda con V1/V2/V3 + número/entrada.
 *  - Chip pequeño arriba a la derecha con el plano.
 *
 * Uso: node _gen_frame.cjs frames.json CARPETA_SALIDA
 */
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const [, , jsonPath, outDir] = process.argv;
if (!jsonPath || !outDir) { console.error("Uso: node _gen_frame.cjs frames.json CARPETA_SALIDA"); process.exit(1); }
const { marca, escenas } = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
fs.mkdirSync(outDir, { recursive: true });

const page = (m, e) => `<!doctype html><html><head><meta charset="utf-8">
${m.fuenteCss ? `<link href="${m.fuenteCss}" rel="stylesheet">` : ""}
<style>
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:540px;height:960px;overflow:hidden;background:${e.bg || "#1C1C1B"};font-family:'${m.fuente || "Montserrat"}',sans-serif}
.ph{position:absolute;${e.fotoCss || "width:100%;height:100%;object-fit:cover;top:0;left:0"}}
.grad{position:absolute;left:0;right:0;bottom:0;height:52%;background:linear-gradient(0deg, rgba(0,0,0,.85) 0%, rgba(0,0,0,.55) 40%, rgba(0,0,0,0) 100%)}
.tl{position:absolute;top:22px;left:22px;background:${m.hi};color:${m.ink};font-weight:800;font-size:16px;padding:7px 11px;border-radius:5px;letter-spacing:.05em}
.tr{position:absolute;top:22px;right:22px;background:rgba(0,0,0,.6);color:#fff;font-weight:600;font-size:13px;padding:7px 10px;border-radius:5px;letter-spacing:.06em;text-transform:uppercase;max-width:280px;text-align:right}
.sub{position:absolute;left:30px;right:30px;bottom:34px;color:#fff;font-weight:700;font-size:24px;line-height:1.28;text-shadow:0 2px 10px rgba(0,0,0,.5)}
.sub b{background:${m.hi};color:${m.ink};padding:2px 8px;border-radius:3px}
.ovly{position:absolute;inset:0;pointer-events:none}
</style></head><body>
<img class="ph" src="file:///${(e.foto || "").replace(/\\/g, "/")}">
<div class="grad"></div>
<svg class="ovly" viewBox="0 0 540 960">${e.svg || ""}</svg>
<div class="tl">${e.tl || ""}</div>
<div class="tr">${e.tr || ""}</div>
<div class="sub">${e.sub || ""}</div>
</body></html>`;

for (const e of escenas) {
  const html = path.resolve(outDir, `${e.id}.html`);
  const png = path.resolve(outDir, `${e.id}.png`);
  fs.writeFileSync(html, page(marca, e));
  execFileSync(CHROME, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1",
    "--window-size=540,960", "--virtual-time-budget=6000", "--allow-file-access-from-files",
    `--screenshot=${png}`, "file:///" + html.replace(/\\/g, "/")], { stdio: "ignore" });
  console.log("hecho", png);
}
