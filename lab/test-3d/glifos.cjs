// node glifos.cjs <carpeta con node_modules> <poppins-700.woff> <salida.json>
const path = require("node:path"), fs = require("node:fs");
const o = require(path.join(path.resolve(process.argv[2]), "node_modules", "opentype.js"));
const b = fs.readFileSync(process.argv[3]);
const f = o.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
const r = {};
for (const c of "0123456789%+.") {
  const g = f.charToGlyph(c), p = g.getPath(0, 0, 1);
  for (const k of p.commands) for (const y of ["y", "y1", "y2"]) if (y in k) k[y] = -k[y];
  const d = p.commands.map((k) => (k.type === "Z" ? "Z" : k.type + [k.x1, k.y1, k.x2, k.y2, k.x, k.y].filter((v) => v !== undefined).map((v) => +v.toFixed(4)).join(" "))).join("");
  r[c] = { d, a: +(g.advanceWidth / f.unitsPerEm).toFixed(4) };
}
fs.writeFileSync(process.argv[4], JSON.stringify(r));
console.log(JSON.stringify(r["1"]));
