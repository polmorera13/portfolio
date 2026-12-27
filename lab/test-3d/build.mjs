// Genera public/test/ (HTML + JS + fuentes). Uso: npm install && npm run build
import { build, transform } from "esbuild";
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const AQUI = path.dirname(fileURLToPath(import.meta.url)), SAL = path.resolve(AQUI, "../../public/test");
fs.mkdirSync(SAL, { recursive: true });
for (const f of fs.readdirSync(SAL)) if (f.endsWith(".js")) fs.rmSync(path.join(SAL, f));
const r = await build({ entryPoints: [path.join(AQUI, "src/main.js")], bundle: true, splitting: true, format: "esm", minify: true, target: "es2021", outdir: SAL, entryNames: "main-[hash]", chunkNames: "escena-[hash]", metafile: true, legalComments: "none" });
const main = path.basename(Object.keys(r.metafile.outputs).find((o) => /main-/.test(o)));
const { pagina } = await import("./src/pagina.mjs");
const css = (await transform(fs.readFileSync(path.join(AQUI, "src/estilo.css"), "utf8"), { loader: "css", minify: true })).code.trim();
fs.writeFileSync(path.join(SAL, "index.html"), pagina({ css, main }));
// Con --revision=ruta.html, copia sin minificar y con el sello, para pasarle el verificador de Hallmark
const rev = process.argv.find((a) => a.startsWith("--revision=")); if (rev) fs.writeFileSync(rev.slice(11), pagina({ css: fs.readFileSync(path.join(AQUI, "src/estilo.css"), "utf8"), main }));
for (const [o, m] of Object.entries(r.metafile.outputs)) console.log(path.basename(o), Math.round(m.bytes / 1024) + " KB");
