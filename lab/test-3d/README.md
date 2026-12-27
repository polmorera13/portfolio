# /test/ — variante 3D de la web

Página aislada (noindex) que se publica en https://polmorera.es/test/. No comparte código ni dependencias con la web principal.

- `src/pagina.mjs`: textos y HTML. Solo contenido ya publicado en la web.
- `src/estilo.css`: estilos (van dentro del HTML).
- `src/main.js`: scroll, carrusel, claquetas y carga diferida del 3D.
- `src/scene.js`: escena de three.js (cámara, capas, 3×3).
- En el móvil el 3D arranca con el primer gesto; hasta entonces se ve su mismo fotograma en imagen.
- `../../public/test/img/fija-*.webp`: fotogramas de la propia escena; se ven antes del 3D y cuando no hay WebGL, movimiento o JavaScript.

Para cambiarla: `npm install && npm run build` en esta carpeta y subir lo que cambie en `public/test/`.
Las imágenes se cachean 30 días: si una cambia, cámbiale el número del nombre.
Para quitarla: borrar `lab/test-3d/` y `public/test/`.

Revisión de estilo (Hallmark y Unslop): `node build.mjs --revision=ruta/index.html` genera una copia sin minificar para `sloplint.mjs`. El fallo 56 es conocido: los dos bloques fijos son la misma escena encadenada.
