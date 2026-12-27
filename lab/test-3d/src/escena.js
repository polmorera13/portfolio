// Escena 3D de /test/: un único lienzo fijo detrás del contenido.
// 1 unidad = 100 px de la página en z = 0. La cámara baja con el scroll nativo,
// así que nada se clava: lo que está más cerca o más lejos se mueve distinto y da la profundidad.
import * as THREE from "three";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import GLIFOS from "./glifos.json";

const U = 100;
const FOV = 26;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const suave = (t) => t * t * (3 - 2 * t);
const amort = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const TAU = Math.PI * 2;

export function crearEscena({ lienzo, marcas, horizontales, atlas, estado, reducido }) {
  const movil = matchMedia("(max-width: 860px)").matches;
  const R = new THREE.WebGLRenderer({ canvas: lienzo, alpha: true, antialias: true, powerPreference: "high-performance" });
  R.setClearColor(0, 0);
  R.toneMapping = THREE.ACESFilmicToneMapping;
  R.toneMappingExposure = 1.05;
  const E = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(FOV, 1, 0.5, 120);
  const carga = new THREE.TextureLoader();
  let vw = 1, vh = 1, dist = 10, dpr = 1;

  /* ---------- luz de estudio: dos ventanas grandes y un contraluz azul ---------- */
  {
    const s = new THREE.Scene();
    const cielo = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: "varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: "varying vec3 p;void main(){float h=normalize(p).y*.5+.5;gl_FragColor=vec4(mix(vec3(.02,.05,.11),vec3(.16,.34,.62),h),1.);}",
    }));
    s.add(cielo);
    const panel = (w, h, x, y, z, c, i) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
    };
    panel(7, 11, -11, 5, 9, "#ffffff", 7);
    panel(3, 13, 12, 3, 6, "#cfe4ff", 9);
    panel(16, 3, 0, 14, 2, "#ffffff", 5);
    panel(12, 4, 2, 4, -14, "#5aa2f2", 5);
    const pm = new THREE.PMREMGenerator(R);
    E.environment = pm.fromScene(s, 0.02).texture;
    pm.dispose();
  }
  const sol = new THREE.DirectionalLight("#fff", 2.2); sol.position.set(-6, 8, 10);
  E.add(sol, sol.target);

  /* ---------- móviles ---------- */
  const redondo = (w, h, r) => {
    const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
    s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0);
    s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2);
    s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
    s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
    return s;
  };
  const PW = 0.53, PH = 1, SW = 0.5, SH = 0.97;
  const gCuerpo = new THREE.ExtrudeGeometry(redondo(PW - 0.02, PH - 0.02, 0.075), { depth: 0.026, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 5, curveSegments: 18 });
  gCuerpo.translate(0, 0, -0.023);
  const gPant = new THREE.ShapeGeometry(redondo(SW, SH, 0.066), 18);
  const uvs = (g, girado) => {
    const p = g.attributes.position, uv = new Float32Array(p.count * 2);
    const asp = SW / SH, ideal = 9 / 16, k = asp / ideal; // recorta un poco por los lados
    for (let i = 0; i < p.count; i++) {
      const a = p.getX(i) / SW, b = p.getY(i) / SH;
      if (girado) { uv[i * 2] = 0.5 - b; uv[i * 2 + 1] = 0.5 + a * k; }
      else { uv[i * 2] = 0.5 + a * k; uv[i * 2 + 1] = 0.5 + b; }
    }
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  };
  uvs(gPant, false);
  const gPantH = gPant.clone(); uvs(gPantH, true);
  const gCam = new THREE.ExtrudeGeometry(redondo(0.2, 0.2, 0.055), { depth: 0.012, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 3 });
  const gLente = new THREE.CylinderGeometry(0.036, 0.036, 0.016, 28).rotateX(Math.PI / 2);
  const mCuerpo = new THREE.MeshPhysicalMaterial({ color: "#2b4058", metalness: 0.95, roughness: 0.26, clearcoat: 0.6, clearcoatRoughness: 0.2 });
  const mLente = new THREE.MeshPhysicalMaterial({ color: "#05080d", metalness: 0.2, roughness: 0.05, clearcoat: 1 });
  // brillo del cristal: una franja diagonal que se desplaza al girar el móvil
  const mCristal = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: "varying vec2 u;varying float g;void main(){u=uv;vec3 n=normalize(normalMatrix*vec3(0.,0.,1.));g=n.x*1.5+n.y*.7;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: "varying vec2 u;varying float g;void main(){float d=u.x*.8+u.y*.55-.75-g;float f=smoothstep(.2,0.,abs(d))*.13+smoothstep(.05,0.,abs(d-.3))*.07;gl_FragColor=vec4(vec3(.8,.9,1.)*f,1.);}",
  });

  const texturas = new Map();
  const foto = (url) => {
    if (!texturas.has(url)) { const t = carga.load(url); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; texturas.set(url, t); }
    return texturas.get(url);
  };
  class Pantalla {
    constructor(clave, geo) {
      this.clave = clave; this.quiere = false; this.v = null;
      this.mat = new THREE.MeshBasicMaterial({ map: foto(`/test/v/${clave}.webp`), toneMapped: false, transparent: true });
      this.malla = new THREE.Mesh(geo, this.mat); this.malla.position.z = 0.0145;
    }
    tic() {
      if (this.quiere && !this.v) {
        const v = this.v = document.createElement("video");
        v.muted = true; v.loop = true; v.playsInline = true; v.preload = "auto"; v.setAttribute("playsinline", "");
        v.src = `/test/v/${this.clave}.mp4`;
        v.addEventListener("playing", () => {
          if (this.t) return;
          this.t = new THREE.VideoTexture(v); this.t.colorSpace = THREE.SRGBColorSpace; this.mat.map = this.t; this.mat.needsUpdate = true;
        });
      }
      if (!this.v) return;
      if (this.quiere && this.v.paused && !this.pide) { this.pide = true; this.v.play().catch(() => {}).finally(() => { this.pide = false; }); }
      else if (!this.quiere && !this.v.paused) this.v.pause();
    }
  }
  const tuya = (() => {
    const c = document.createElement("canvas"); c.width = 540; c.height = 960; const x = c.getContext("2d");
    const pinta = () => {
      const g = x.createLinearGradient(0, 0, 540, 960); g.addColorStop(0, "#f4f8fd"); g.addColorStop(1, "#bcd6f3"); x.fillStyle = g; x.fillRect(0, 0, 540, 960);
      x.fillStyle = "#0d1b2a"; x.textAlign = "center"; x.font = "700 104px Poppins, sans-serif";
      x.fillText("Aquí", 270, 420); x.fillText("va tu", 270, 525); x.fillText("marca", 270, 630); t.needsUpdate = true;
    };
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; pinta();
    document.fonts?.load("700 104px Poppins").then(pinta); return t;
  })();

  const moviles = marcas.map((m, i) => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(gCuerpo, mCuerpo));
    const isla = new THREE.Mesh(gCam, mCuerpo); isla.position.set(0.13, 0.35, -0.045); g.add(isla);
    for (const [x, y] of [[-0.045, 0.045], [0.045, -0.045], [-0.045, -0.045]]) { const l = new THREE.Mesh(gLente, mLente); l.position.set(0.13 + x, 0.35 + y, -0.05); g.add(l); }
    const p = new Pantalla(m.clave, gPant); g.add(p.malla);
    let h = null; if (horizontales[i]) { h = new Pantalla(horizontales[i].clave, gPantH); h.mat.opacity = 0; h.malla.position.z = 0.0155; g.add(h.malla); }
    let mia = null; if (i === 0) { mia = new THREE.Mesh(gPant, new THREE.MeshBasicMaterial({ map: tuya, toneMapped: false, transparent: true, opacity: 0 })); mia.position.z = 0.0165; g.add(mia); }
    const cr = new THREE.Mesh(gPant, mCristal); cr.position.z = 0.018; g.add(cr);
    g.rotation.order = "YXZ"; E.add(g);
    return { g, p, h, mia, color: new THREE.Color(m.color), azar: (i * 0.618) % 1 };
  });
  const N = moviles.length;

  /* ---------- Pol: foto recortada con relieve, luz de las pantallas y sombra de los móviles ---------- */
  const VS = `uniform sampler2D relieve;uniform float hondo;varying vec2 u;varying vec3 w;
    void main(){u=uv;float h=texture2D(relieve,uv).b;vec3 p=position;p.z+=h*hondo;vec4 q=modelMatrix*vec4(p,1.);w=q.xyz;gl_Position=projectionMatrix*viewMatrix*q;}`;
  const FS = `uniform sampler2D foto,relieve;uniform vec3 luzP[3];uniform vec3 luzC[3];uniform vec4 sombra[3];uniform float opaco,corte;varying vec2 u;varying vec3 w;
    void main(){vec4 c=texture2D(foto,u);if(c.a<.012||w.y<corte)discard;vec3 n=texture2D(relieve,u).rgb;vec3 N=normalize(vec3(n.rg*2.-1.,.55));
      float ao=1.;for(int i=0;i<3;i++){vec2 d=(w.xy-sombra[i].xy)/vec2(.62,1.);ao*=1.-sombra[i].w*(1.-smoothstep(.1,1.,length(d)/sombra[i].z));}
      vec3 col=c.rgb*ao;
      for(int i=0;i<3;i++){vec3 L=luzP[i]-w;float d=length(L);float k=max(dot(N,L/d),0.)/(1.+d*d*.16);col+=luzC[i]*k*(.18+c.rgb*.9);}
      gl_FragColor=vec4(col,c.a*opaco);}`;
  const figuras = [];
  function figura({ base, ancho, alto, el, hondo = 0.5 }) {
    const f = carga.load(`/test/img/${base}.webp`, () => { m.visible = true; f.lista = true; el.dispatchEvent(new CustomEvent("lista")); });
    f.colorSpace = THREE.NoColorSpace; f.anisotropy = 4; f.premultiplyAlpha = false;
    const r = carga.load(`/test/img/${base}-relieve.png`); r.colorSpace = THREE.NoColorSpace;
    const mat = new THREE.ShaderMaterial({
      vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: true,
      uniforms: { foto: { value: f }, relieve: { value: r }, hondo: { value: hondo }, opaco: { value: 1 }, corte: { value: -1e9 },
        luzP: { value: [0, 0, 0].map(() => new THREE.Vector3(0, 0, -50)) }, luzC: { value: [0, 0, 0].map(() => new THREE.Vector3()) }, sombra: { value: [0, 0, 0].map(() => new THREE.Vector4(0, 0, 1, 0)) } },
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 48, 64), mat); m.visible = false; E.add(m);
    const o = { m, mat, el, asp: ancho / alto }; figuras.push(o); return o;
  }
  const $ = (q) => document.querySelector(q);
  const polA = figura({ base: "pol-brazos", ancho: +$("#pol-a").width, alto: +$("#pol-a").height, el: $("#pol-a") });
  const polC = figura({ base: "pol-manos", ancho: +$("#pol-c").width, alto: +$("#pol-c").height, el: $("#pol-c"), hondo: 0.4 });

  /* ---------- cifras en volumen ---------- */
  const mCifra = new THREE.MeshPhysicalMaterial({ color: "#f4f6f9", roughness: 0.3, metalness: 0, clearcoat: 0.8, clearcoatRoughness: 0.18 });
  const mCanto = new THREE.MeshPhysicalMaterial({ color: "#2d6fb8", roughness: 0.35, metalness: 0.15, clearcoat: 0.6 });
  const cifras = [...document.querySelectorAll("[data-cifra]")].map((el) => {
    const g = new THREE.Group(); let x = 0;
    for (const ch of el.dataset.cifra) {
      const gl = GLIFOS[ch]; if (!gl) { x += 0.22; continue; }
      if (gl.d) {
        const sh = new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${gl.d}"/></svg>`).paths.flatMap((p) => SVGLoader.createShapes(p));
        const geo = toCreasedNormals(new THREE.ExtrudeGeometry(sh, { depth: 0.2, bevelEnabled: true, bevelThickness: 0.022, bevelSize: 0.014, bevelSegments: 5, curveSegments: 14 }), 0.5);
        const m = new THREE.Mesh(geo, [mCifra, mCanto]); m.position.set(x, 0, -0.1); g.add(m);
      }
      x += gl.a;
    }
    const ejes = new THREE.Group(); g.position.x = -x / 2; g.position.y = -0.35; ejes.add(g); E.add(ejes);
    return { el, g: ejes, ancho: x };
  });

  /* ---------- galaxia: cientos de vídeos girando alrededor de la última cifra ---------- */
  const NG = movil ? 130 : 260;
  const gT = new THREE.ShapeGeometry(redondo(0.5625, 1, 0.07), 6);
  { const p = gT.attributes.position, uv = gT.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 0.5625 + 0.5, p.getY(i) + 0.5); }
  const celda = new Float32Array(NG * 2);
  for (let i = 0; i < NG; i++) { const k = (i * 7) % atlas.n; celda[i * 2] = k % atlas.cols; celda[i * 2 + 1] = Math.floor(k / atlas.cols); }
  gT.setAttribute("celda", new THREE.InstancedBufferAttribute(celda, 2));
  const tAtlas = carga.load(atlas.url); tAtlas.colorSpace = THREE.NoColorSpace; tAtlas.anisotropy = 4;
  const mGal = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true, uniforms: { t: { value: tAtlas }, rej: { value: new THREE.Vector2(atlas.cols, atlas.filas) }, niebla: { value: new THREE.Vector2(10, 30) } },
    vertexShader: "attribute vec2 celda;uniform vec2 rej;varying vec2 v;varying float d;void main(){v=vec2((celda.x+uv.x)/rej.x,1.-(celda.y+1.-uv.y)/rej.y);vec4 p=viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.);d=-p.z;gl_Position=projectionMatrix*p;}",
    fragmentShader: "uniform sampler2D t;uniform vec2 niebla;varying vec2 v;varying float d;void main(){float k=smoothstep(niebla.x,niebla.y,d);vec3 c=texture2D(t,v).rgb;if(!gl_FrontFacing)c=vec3(.07,.13,.2);gl_FragColor=vec4(mix(c,vec3(.051,.106,.165),k),1.);}",
  });
  const gal = new THREE.InstancedMesh(gT, mGal, NG); gal.frustumCulled = false; gal.visible = false; E.add(gal);
  const orb = Array.from({ length: NG }, (_, i) => {
    const r = Math.sqrt((i + 0.5) / NG), h = Math.sin(i * 127.1) * 43758.5453, k = h - Math.floor(h);
    return { r, a: i * 2.39996, y: (k - 0.5) * (1.2 - r * 0.7), s: 0.75 + k * 0.5, v: 0.6 + (1 - r) * 0.8 };
  });

  /* ---------- medidas de la página ---------- */
  const A = {};
  const rect = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + scrollY + r.height / 2, w: r.width, h: r.height, el }; };
  function medir() {
    vw = innerWidth; vh = lienzo.clientHeight || innerHeight;
    dpr = Math.min(devicePixelRatio || 1, movil ? 1.6 : 1.75);
    R.setPixelRatio(dpr); R.setSize(vw, vh, false);
    dist = vh / U / 2 / Math.tan((FOV * Math.PI) / 360);
    cam.aspect = vw / vh; cam.far = dist + 60; cam.updateProjectionMatrix();
    mGal.uniforms.niebla.value.set(dist - 1, dist + 13);
    A.hero = rect($("#pol-a")); { const s = rect($("#inicio")); A.hero.oy = s.y + s.h * (movil ? 0.26 : 0.14); A.hero.oh = s.h; } A.trab = rect($("#escenario")); A.emp = rect($("#pantallas"));
    A.gal = rect($("#galaxia")); A.pro = rect($("#proceso")); A.fin = rect($("#pol-c"));
    for (const c of cifras) c.r = rect(c.el);
    for (const f of figuras) { const r = rect(f.el); f.r = r; f.m.scale.set(r.w / U, r.h / U, 1); f.m.position.set((r.x - vw / 2) / U, -r.y / U, 0); const sec = rect(f.el.closest('section')); f.mat.uniforms.corte.value = -(sec.y + sec.h / 2) / U; }
  }
  const X = (px) => (px - vw / 2) / U, Y = (py) => -py / U;

  /* ---------- formaciones: dónde está cada móvil en cada parte de la página ---------- */
  const P = () => ({ x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, s: 1 });
  let giro = 0, actual = 0, sel = 0, bajada = 0;
  const formas = {
    hero(i, o, t) {
      const r = A.hero, a = (i / N) * TAU + giro, ancho = r.w * (movil ? 0.52 : 0.6) / U;
      const c = Math.cos(a), s = Math.sin(a);
      o.x = X(r.x) + c * ancho * (c < 0 && !movil ? Math.min(0.8, (r.x - vw * 0.5 - r.oh * 0.075) / U / ancho) : 1); o.z = s * 2.5 + 0.25;
      o.y = Y(r.oy + bajada * r.oh * (movil ? 0.34 : 0.2)) - s * (r.oh / U) * (movil ? 0.12 : 0.17) + Math.sin(t * 0.7 + i) * 0.05;
      o.ry = c * 0.55 + (s < 0 ? c * 0.25 : 0); o.rx = -0.05 + s * 0.1; o.rz = -c * 0.1;
      o.s = (r.oh / U) * (movil ? 0.25 : 0.34); return o;
    },
    trab(i, o, t) {
      const r = A.trab; let d = i - actual; d = ((((d + N / 2) % N) + N) % N) - N / 2;
      const a = Math.abs(d), s = Math.sign(d), k = Math.min(a, 1);
      const alto = Math.min(r.h, movil ? r.w * 1.5 : 9e9) / U;
      o.s = alto * 0.94; o.x = X(r.x + (movil ? 0 : vw * 0.035)) + s * (k * alto * (s < 0 && !movil ? 0.4 : 0.47) + Math.max(0, a - 1) * alto * (s < 0 && !movil ? 0.06 : 0.3));
      o.z = 0.5 - k * 2 - Math.max(0, a - 1) * 1.7; o.y = Y(r.y) + (1 - k) * Math.sin(t * 0.8) * 0.04;
      o.ry = -s * k * 0.62 + (1 - k) * (raton.x * 0.22 - 0.1); o.rx = (1 - k) * raton.y * 0.12; o.rz = 0;
      const f = s < 0 && !movil ? clamp((a - 1.15) / 0.7) : clamp((a - 2.6) / 1); o.s *= 1 - f * 0.999; return o;
    },
    emp(i, o, t) {
      const r = A.emp, w = Math.min(r.w / U, (r.h / U) * 1.5);
      if (i > 2) { o.x = X(r.x) + (i % 2 ? -1 : 1) * w * 0.9; o.y = Y(r.y) + (i - 5) * 1.4; o.z = -9; o.s = 0.001; o.rz = 1; o.ry = o.rx = 0; return o; }
      const d = (((i - sel) % 3) + 3) % 3, m = selMez[i];
      const fx = d === 1 ? 0.24 : d === 2 ? -0.22 : 0, fy = d === 1 ? 0.3 : d === 2 ? -0.31 : 0;
      o.s = w * lerp(0.62, 0.93, m); o.x = X(r.x) + lerp(d ? fx : 0, 0, m) * w; o.y = Y(r.y) + lerp(d ? fy : 0, 0, m) * w + Math.sin(t * 0.6 + i * 2) * 0.05;
      o.z = lerp(-2.6, 0.6, m); o.rz = Math.PI / 2 ; o.ry = (movil ? 0.12 : 0.3) * (d === 2 ? -1 : 1) + raton.x * 0.16; o.rx = raton.y * 0.1 + (d === 1 ? 0.12 : 0); return o;
    },
    nada(i, o) {
      const r = A.gal, a = (i / N) * TAU; o.x = X(r.x) + Math.cos(a) * 7; o.y = Y(r.y) + Math.sin(a) * 3; o.z = -7; o.s = 0.001; o.rz = a; o.rx = 0; o.ry = 2; return o;
    },
    fin(i, o, t) {
      const r = A.fin, esc = r.h / U;
      if (i === 0) { o.x = X(r.x) + r.w / U * 0.0; o.y = Y(r.y) - esc * 0.075 + Math.sin(t * 0.9) * 0.07; o.z = 1.2; o.s = esc * 0.33; o.ry = Math.sin(t * 0.5) * 0.3 + raton.x * 0.2; o.rx = -0.06; o.rz = 0.03; return o; }
      const a = ((i - 1) / (N - 1)) * Math.PI + Math.PI * 0.0 + Math.sin(t * 0.16) * 0.12, c = Math.cos(a), s = Math.sin(a);
      const rx = Math.min(r.w * 0.52, vw * (movil ? 0.6 : 0.36)) / U;
      o.x = Math.max(movil ? -99 : X(vw * 0.44), X(r.x) + c * rx); o.y = Y(r.y) - esc * 0.02 + s * esc * 0.5 + Math.sin(t * 0.7 + i * 1.7) * 0.06; o.z = -1.6 - s * 1.2; o.s = esc * 0.3;
      o.ry = -c * 0.5; o.rz = -c * 0.22; o.rx = 0.05; return o;
    },
  };
  // orden de la página: [formación, ancla, medio tramo en el que se queda quieta]
  const ruta = () => [["hero", A.hero.y, 0.22], ["trab", A.trab.y, 0.2], ["emp", A.emp.y, 0.2], ["nada", cifras[0].r.y, 0], ["nada", A.pro.y, 0.4], ["fin", A.fin.y, 0.12]];

  /* ---------- bucle ---------- */
  const raton = { x: 0, y: 0, dx: 0, dy: 0 };
  addEventListener("pointermove", (e) => { if (e.pointerType !== "mouse") return; raton.dx = (e.clientX / innerWidth) * 2 - 1; raton.dy = (e.clientY / innerHeight) * 2 - 1; }, { passive: true });
  const selMez = [1, 0, 0]; const pa = P(), pb = P(), q = new THREE.Object3D(); const poses = moviles.map(P);
  let ant = performance.now(), t = 0, marcha = true, lentos = 0, primera = true, entrada = 0;
  function cuadro(ahora) {
    if (!marcha) return;
    requestAnimationFrame(cuadro);
    const dt = Math.min(0.05, (ahora - ant) / 1000); lentos = lerp(lentos, ahora - ant, 0.04); ant = ahora;
    if (lentos > 30 && dpr > 1 && t > 3) { dpr = Math.max(1, dpr - 0.25); R.setPixelRatio(dpr); R.setSize(vw, vh, false); lentos = 16; }
    if (!reducido) { t += dt; giro += dt * 0.13; }
    entrada = reducido ? 1 : Math.min(1, entrada + dt / 1.5);
    raton.x = amort(raton.x, reducido ? 0 : raton.dx, 4, dt); raton.y = amort(raton.y, reducido ? 0 : raton.dy, 4, dt);
    const y = scrollY, centro = y + vh / 2;

    // cámara con el scroll nativo y ventana desplazada con el ratón (z = 0 no se mueve)
    const ox = raton.x * 0.55, oy = -raton.y * 0.3;
    cam.position.set(ox, Y(centro) + oy, dist);
    cam.updateProjectionMatrix(); const e = cam.projectionMatrix.elements;
    e[8] = (-e[0] * ox) / dist; e[9] = (-e[5] * oy) / dist; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    sol.position.set(-6, Y(centro) + 8, 10); sol.target.position.set(0, Y(centro), 0);

    // qué formación toca
    const R_ = ruta(); let k = 0; while (k < R_.length - 2 && centro > R_[k + 1][1]) k++;
    const a = R_[k], b = R_[k + 1], tramo = Math.max(1, b[1] - a[1]); let f = clamp((centro - a[1]) / tramo);
    f = suave(clamp((f - a[2]) / Math.max(0.01, 1 - a[2] - b[2])));
    let da = estado.activa - actual; da = ((((da + N / 2) % N) + N) % N) - N / 2;
    actual = estado.arrastre != null ? estado.arrastre : reducido ? actual + da : actual + da * (1 - Math.exp(-7 * dt));
    sel = estado.horizontal; for (let i = 0; i < 3; i++) selMez[i] = reducido ? +(i === sel) : amort(selMez[i], +(i === sel), 5, dt);
    const enHero = k === 0 ? 1 - f : 0, enTrab = k === 0 ? f : k === 1 ? 1 - f : 0, enEmp = k === 1 ? f : k === 2 ? 1 - f : 0, enFin = k === 4 ? f : 0;
    bajada = clamp(y / vh, 0, 1.2); const giroScroll = giro; giro += clamp((y - A.hero.y + A.hero.h / 2) / vh, 0, 1.4) * 1.5;
    const orden = [];
    moviles.forEach((m, i) => {
      formas[a[0]](i, pa, t); formas[b[0]](i, pb, t); const o = poses[i];
      const g = clamp(f * 1.35 - m.azar * 0.35), h = suave(g);
      for (const c in o) o[c] = lerp(pa[c], pb[c], h);
      const arco = Math.sin(h * Math.PI); o.z += arco * (1.2 + m.azar * 1.4) * (o.s > 0.05 ? 1 : 0); o.ry += arco * (m.azar - 0.5) * 1.6; o.rx += arco * 0.35;
      if (entrada < 1) { const n = 1 - Math.pow(1 - clamp(entrada * 1.7 - i * 0.09), 4); o.s *= Math.max(0.001, n); o.ry += (1 - n) * 2.4; o.y -= (1 - n) * 1.6; }
      m.g.position.set(o.x, o.y, o.z); m.g.rotation.set(o.rx, o.ry, o.rz); m.g.scale.setScalar(o.s); m.g.visible = o.s > 0.02;
      if (m.h) m.h.mat.opacity = clamp((k === 1 ? h : k === 2 ? 1 : 0) * 3 - 1.2);
      if (m.mia) m.mia.material.opacity = clamp(enFin * 3 - 1);
      orden.push({ i, z: o.z });
    });
    giro = giroScroll;

    // qué vídeos se mueven (pocos a la vez, para que el móvil no sufra)
    orden.sort((p, r) => r.z - p.z); const max = movil ? 2 : 4, viva = new Set();
    if (enHero > 0.15) orden.slice(0, max).forEach((v) => viva.add(v.i));
    if (enTrab > 0.4) { viva.clear(); viva.add(((estado.activa % N) + N) % N); }
    if (enFin > 0.2) orden.filter((v) => v.i).slice(0, max).forEach((v) => viva.add(v.i));
    const quieto = estado.pausa || reducido;
    moviles.forEach((m, i) => { m.p.quiere = !quieto && viva.has(i) && m.g.visible; m.p.tic(); if (m.h) { m.h.quiere = !quieto && enEmp > 0.4 && i === sel; m.h.tic(); } });

    // Pol: las tres pantallas de delante le dan luz de color y sombra
    for (const fig of figuras) {
      const cerca = Math.abs(fig.r.y - centro) < vh / 2 + fig.r.h / 2 + 80; fig.m.visible = cerca && !!fig.mat.uniforms.foto.value.lista;
      if (!cerca) continue;
      fig.m.rotation.y = raton.x * 0.06; fig.m.rotation.x = raton.y * 0.025;
      const u = fig.mat.uniforms; let j = 0;
      for (const v of orden) {
        if (j > 2) break; const o = poses[v.i]; if (o.z < 0.2 || o.s < 0.1) continue;
        const mm = moviles[v.i]; u.luzP.value[j].set(o.x, o.y + 0.4, o.z + 0.8); const fz = 0.34; u.luzC.value[j].set(mm.color.r * fz, mm.color.g * fz, mm.color.b * fz);
        u.sombra.value[j].set(o.x + 0.22, o.y - 0.3, o.s * 0.78, clamp(0.62 - o.z * 0.12) * clamp(o.z)); j++;
      }
      for (; j < 3; j++) { u.luzC.value[j].set(0, 0, 0); u.sombra.value[j].w = 0; }
    }
    for (const c of cifras) {
      const d = (c.r.y - centro) / vh; c.g.visible = Math.abs(d) < 0.85; if (!c.g.visible) continue;
      const s = c.r.w / U / c.ancho; c.g.scale.setScalar(s); c.g.position.set(X(c.r.x), Y(c.r.y), 0);
      c.g.rotation.set(d * 0.5 + raton.y * 0.08, d * 0.9 + raton.x * 0.22, 0);
    }
    const dg = (A.gal.y - centro) / vh; gal.visible = Math.abs(dg) < 1.25;
    if (gal.visible) {
      const rx = Math.max(vw * 0.62, 520) / U;
      orb.forEach((o, i) => {
        const an = o.a + t * 0.05 * o.v - dg * 0.9 * o.v, ra = 1.9 + o.r * rx;
        q.position.set(X(A.gal.x) + Math.cos(an) * ra, Y(A.gal.y) + o.y * (A.gal.h / U) * 0.5 + Math.sin(an) * 0.9, -4.6 + Math.sin(an) * ra * 0.62);
        q.position.z = -1.5 - (ra * 0.62 + 4.6 - 1.5 - (q.position.z + 4.6)) * 0.72; q.rotation.set(0.05, -Math.cos(an) * 0.5, 0); const s = o.s * (movil ? 0.72 : 1) * clamp(1.6 - Math.abs(dg)); q.scale.setScalar(s); q.updateMatrix(); gal.setMatrixAt(i, q.matrix);
      });
      gal.instanceMatrix.needsUpdate = true;
    }
    R.render(E, cam);
    if (primera) { primera = false; document.documentElement.classList.add("gl"); }
  }

  medir(); let espera; const re = () => { clearTimeout(espera); espera = setTimeout(medir, 80); };
  new ResizeObserver(re).observe(document.body); addEventListener("resize", re); document.fonts?.ready.then(medir);
  document.addEventListener("visibilitychange", () => { if (document.hidden) { marcha = false; moviles.forEach((m) => { m.p.v?.pause(); m.h?.v?.pause(); }); } else if (!marcha) { marcha = true; ant = performance.now(); requestAnimationFrame(cuadro); } });
  lienzo.addEventListener("webglcontextlost", () => { marcha = false; document.documentElement.classList.remove("gl"); });
  requestAnimationFrame(cuadro);
  return { medir, info: () => ({ dpr, ms: +lentos.toFixed(1), dibujos: R.info.render.calls, triangulos: R.info.render.triangles, foto: polA.m.visible }) };
}
