// node build.mjs <carpeta con node_modules de three y esbuild>
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const aqui = path.dirname(fileURLToPath(import.meta.url));
const nm = path.resolve(process.argv[2] || aqui, "node_modules");
const { build } = createRequire(path.join(nm, "x.js"))("esbuild");
const r = await build({
  entryPoints: [path.join(aqui, "src/main.js")], bundle: true, minify: true, format: "esm", target: "es2020",
  outfile: path.resolve(aqui, "../../public/test/test.js"), nodePaths: [nm], metafile: true, legalComments: "none",
});
console.log("test.js", Object.values(r.metafile.outputs)[0].bytes, "bytes");
