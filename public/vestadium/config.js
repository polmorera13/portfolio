/* Conexión de la propuesta con la API de respuestas (api.polmorera.es).
   Desde el 2 dic 2026 esta página es la de conceptos orgánicos; sus respuestas van a la ruta
   genérica /api/propuestas/vestadium-organico/ (las de los guiones antiguos siguen en /data/vestadium.json).
   defaultKey: para Vestadium el enlace va sin ?k= (más limpio para el cliente); respuestas.js la usa como fallback. */
window.PROPUESTA_CONFIG = {
  apiBase: 'https://api.polmorera.es',
  slug: 'vestadium-organico',
  defaultKey: 'vst-idbb2yxwsqk18g'
};
