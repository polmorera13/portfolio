# /test/ (página de prueba, noindex)

- `src/escena.js`: la escena 3D (móviles, Pol con relieve, cifras, mural). `src/main.js`: controles.
- HTML y CSS a mano en `public/test/`. `public/test/test.js` se genera, no se edita.
- Compilar: en una carpeta aparte `npm i three@0.169.0 esbuild opentype.js` y luego `node lab/test-3d/build.mjs <esa carpeta>`.
- Las tres fotos (`pol-brazos`, `pol-manos`, `pol-movil`) y el estudio se hicieron con ChatGPT a partir de fotos reales de Pol (27 dic 2026).
