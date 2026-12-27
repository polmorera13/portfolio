// Escena 3D de /test/. Un solo lienzo fijo y tres momentos:
//   1. plató: Pol + cámara sobre una mesa (portada). Al bajar, se entra por el objetivo.
//   2. capas: un vídeo vertical desmontado en capas, y de uno salen nueve (3 anuncios × 3 ganchos).
//   3. cierre: la cámara, de frente, te sigue con el objetivo.
// Todo el modelo está hecho con código; las fotos y los clips son de Pol, ya publicados en la web.
import {
  AmbientLight, CanvasTexture, CircleGeometry, Color, CylinderGeometry, DirectionalLight, Group, InstancedMesh, LatheGeometry,
  LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, NeutralToneMapping, NoColorSpace,
  PerspectiveCamera, PlaneGeometry, PMREMGenerator, RingGeometry, Scene, ShaderMaterial, SRGBColorSpace, TextureLoader,
  TorusGeometry, Vector2, Vector4, VideoTexture, WebGLRenderer, BoxGeometry, SphereGeometry, DoubleSide, BufferGeometry, BufferAttribute, Points,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

const NAVY = "#0d1b2a", AZUL = "#2d6fb8", CLARO = "#8fc0f2", BLANCO = "#f4f6f9", ROJO = "#ff4b3e";
const FOV = 26, DIST = 1 / Math.tan((FOV / 2) * (Math.PI / 180)); // con zoom 1, dos unidades ocupan el alto de la vista
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const tramo = (x, a, b) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const amortigua = (v, a, dt, k) => mix(a, v, Math.exp(-k * dt)); // igual a 60 que a 120 Hz

// El arranque va a trozos: entre uno y otro el navegador puede atender el scroll y los toques
const respira = () => new Promise((ok) => setTimeout(ok, 0));

export async function crear({ canvas, context, img, movil, quieto = false }) {
  await respira();
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: quieto });
  renderer.toneMapping = NeutralToneMapping;
  renderer.setClearColor(0x000000, 0);
  const DPR = Math.min(window.devicePixelRatio || 1, movil ? 1.6 : 1.75);
  renderer.setPixelRatio(quieto ? 1 : DPR);

  await respira();
  const scene = new Scene();
  const cam = new PerspectiveCamera(FOV, 1, 0.1, 40);
  cam.position.z = DIST;

  // ── Luz de estudio: tres pantallas de luz que se reflejan en el cristal ──
  {
    const s = new Scene();
    const luz = (x, y, z, w, h, i, c = "#ffffff") => {
      const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(c).multiplyScalar(i), side: DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
    };
    s.background = new Color("#070f19");
    luz(-4.5, 3, 3.2, 2, 3.4, 13, "#fff3e2"); luz(4.6, 1.8, -2.4, 0.9, 5, 26, "#a9d2ff"); luz(-4.6, 1, -2.6, 0.5, 5, 13, "#7db8ff"); luz(0.6, 6, -1.4, 5, 1.2, 9, "#d8eaff"); luz(0, -5, 2, 9, 4, 0.5, AZUL);
    const p = new PMREMGenerator(renderer);
    scene.environment = p.fromScene(s, 0.03).texture;
    p.dispose();
  }
  await respira();
  scene.add(new AmbientLight("#8fb8e6", 0.28));
  const clave = new DirectionalLight("#fff1de", 1.7); clave.position.set(-3.4, 3, 3); scene.add(clave);
  const contra = new DirectionalLight("#9fcbff", 4.2); contra.position.set(3.2, 3.6, -3.4); scene.add(contra);

  // ── Texturas ──
  const carga = new TextureLoader();
  const foto = (n) => carga.loadAsync(img + n).then((t) => {
    t.colorSpace = NoColorSpace; t.anisotropy = 4; t.minFilter = LinearMipmapLinearFilter; return t;
  });
  const [tPol, tFondo, tAnuncios, tMonitor] = await Promise.all([
    foto("pol-senala-1.webp"), foto("estudio-1.webp"), foto("anuncios-2.webp"), foto("monitor-1.webp"),
    document.fonts.load("700 40px Poppins"), document.fonts.load("600 40px Poppins"),
  ]);
  const lienzo = (w, h, pinta) => {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const x = c.getContext("2d"); pinta(x, w, h);
    const t = new CanvasTexture(c); t.colorSpace = NoColorSpace; t.anisotropy = 4; t.userData = { x, w, h };
    return t;
  };

  // Lámina plana con esquinas redondeadas. Pinta la imagen tal cual (sin luces ni mapa de tonos).
  const lamina = (map, w, h, o = {}) => {
    const m = new ShaderMaterial({
      transparent: true, depthWrite: false, side: DoubleSide,
      uniforms: {
        map: { value: map }, op: { value: 1 }, uv4: { value: new Vector4(0, 0, 1, 1) }, tam: { value: new Vector2(w, h) }, r: { value: o.r ?? 0 },
        marco: { value: 0 }, corte: { value: 0 }, caja: { value: new Vector4(0, 0, 9, 9) }, izq: { value: o.izq ?? 0 }, luz: { value: 1 }, des: { value: 0 },
      },
      vertexShader: "varying vec2 vUv;varying vec2 vP;void main(){vUv=uv;vP=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: `precision highp float;uniform sampler2D map;uniform float op,r,marco,corte,izq,luz,des;uniform vec4 uv4,caja;uniform vec2 tam;varying vec2 vUv;varying vec2 vP;
        float caj(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
        vec4 lee(vec2 u,float b){vec4 t=texture2D(map,u,b);t.rgb*=t.a;return t;}
        void main(){vec2 u0=uv4.xy+vUv*uv4.zw;vec4 c;
          if(des<.01){c=texture2D(map,u0);}else{float b=log2(1.+des*22.);c=lee(u0,b);float n=1.;
            for(int i=0;i<12;i++){float q=float(i),an=q*2.39996,ra=des*.03*sqrt((q+.5)/12.);c+=lee(u0+vec2(cos(an)/tam.x,sin(an)/tam.y)*ra*uv4.zw,b);n+=1.;}
            c/=n;c.rgb/=max(c.a,1e-3);}
          float d=caj(vP,tam*.5,r),aa=fwidth(d)+1e-5;
          float a=c.a*mix(1.,smoothstep(0.,.05,vUv.x),izq);
          float borde=smoothstep(aa*1.6,0.,abs(d+aa*1.2));
          vec3 col=c.rgb*luz; float cris=marco*(.07+borde*.75);
          col=mix(vec3(.75,.87,1.),col,a/max(a+cris*(1.-a),1e-4)); a=a+cris*(1.-a);
          a*=smoothstep(aa,-aa,d);
          float k=caj(vP-caja.xy,caja.zw,${(0.07).toFixed(2)}); a*=mix(1.,smoothstep(aa,-aa-des*.16,k),corte);
          gl_FragColor=vec4(col,a*op);}`,
    });
    const me = new Mesh(new PlaneGeometry(w, h), m); me.u = m.uniforms; return me;
  };

  // ═════════════ 1. PLATÓ ═════════════
  const plato = new Group(); scene.add(plato);
  const grafito = new MeshStandardMaterial({ color: "#2a394b", roughness: 0.44, metalness: 0.45 });
  const goma = new MeshStandardMaterial({ color: "#18222e", roughness: 0.78, metalness: 0.1 });
  const metal = new MeshStandardMaterial({ color: "#c9d6e4", roughness: 0.28, metalness: 0.9 });
  const azul = new MeshStandardMaterial({ color: "#3f8be0", roughness: 0.35, metalness: 0.5 });
  const rojo = new MeshStandardMaterial({ color: "#d93a2f", roughness: 0.4, emissive: ROJO, emissiveIntensity: 0.25 });

  // Mesa redonda
  const mesa = new Group(); plato.add(mesa); mesa.position.y = -0.84;
  const tablero = new Mesh(new PlaneGeometry(2.7, 3.4), new ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { op: { value: 1 } },
    vertexShader: "varying vec2 p;void main(){p=position.xy-vec2(0.,.7);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `precision highp float;varying vec2 p;uniform float op;
      float azar(vec2 v){return fract(sin(dot(v,vec2(12.9898,78.233)))*43758.5453);}
      void main(){float bx=smoothstep(1.32,.8,abs(p.x)),by=smoothstep(.93,.62,p.y);
        float charco=exp(-dot((p-vec2(.22,.42))*vec2(1.25,1.9),(p-vec2(.22,.42))*vec2(1.25,1.9)));
        float filo=exp(-pow((p.y-.66)*9.,2.))*exp(-pow((p.x-.2)*1.3,2.));
        vec3 c=vec3(.03,.07,.12)+vec3(.13,.29,.5)*charco+vec3(.32,.5,.72)*filo*.55;c+=(azar(gl_FragCoord.xy)-.5)/170.;
        gl_FragColor=vec4(c,bx*by*mix(.97,.9,charco)*op);}` }));
  tablero.rotation.x = -Math.PI / 2; tablero.position.set(0, 0.025, 0.7); tablero.renderOrder = -2; mesa.add(tablero);
  const tSombra = lienzo(256, 256, (x) => { const g = x.createRadialGradient(128, 128, 10, 128, 128, 126); g.addColorStop(0, "rgba(3,8,14,.92)"); g.addColorStop(0.5, "rgba(3,8,14,.5)"); g.addColorStop(1, "rgba(3,8,14,0)"); x.fillStyle = g; x.fillRect(0, 0, 256, 256); });
  const sombra = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: tSombra, transparent: true, depthWrite: false, toneMapped: false })); sombra.rotation.x = -Math.PI / 2; sombra.position.y = 0.027; sombra.renderOrder = -1.5; mesa.add(sombra);

  // Pol (foto real, recortada)
  const ALTO = 1.86, pol = lamina(tPol, (ALTO * 1272) / 1280, ALTO); pol.position.set(0.1, 0.03, -0.42); pol.renderOrder = -1; plato.add(pol); pol.u.corte.value = 1; pol.u.caja.value.set(0, 0.0425, 1.2, 0.8875);
  const polRef = lamina(tPol, (ALTO * 1272) / 1280, ALTO); polRef.scale.y = -1; polRef.renderOrder = -3; polRef.u.des.value = 0.8; polRef.u.corte.value = 1; polRef.u.caja.value.copy(pol.u.caja.value); plato.add(polRef);

  // Cámara
  const camara = new Group(); plato.add(camara);
  const pieza = (g, mat, x = 0, y = 0, z = 0, padre = camara) => { const m = new Mesh(g, mat); m.position.set(x, y, z); padre.add(m); return m; };
  pieza(new RoundedBoxGeometry(1.02, 0.6, 0.32, 5, 0.06), grafito);
  pieza(new RoundedBoxGeometry(1.03, 0.3, 0.33, 4, 0.05), goma, 0, -0.06, 0);
  pieza(new RoundedBoxGeometry(0.21, 0.58, 0.46, 5, 0.09), goma, -0.43, -0.015, 0.05);
  pieza(new RoundedBoxGeometry(0.4, 0.17, 0.33, 5, 0.055), grafito, 0.06, 0.33, 0);
  const dial = new CylinderGeometry(0.075, 0.075, 0.06, 40);
  pieza(dial, metal, -0.24, 0.32, 0); pieza(new CylinderGeometry(0.06, 0.06, 0.05, 40), goma, 0.39, 0.32, -0.02);
  pieza(new CylinderGeometry(0.042, 0.042, 0.06, 32), rojo, -0.43, 0.29, 0.17);
  pieza(new BoxGeometry(0.16, 0.02, 0.16), metal, 0.06, 0.425, 0);
  const piloto = pieza(new SphereGeometry(0.017, 16, 12), new MeshBasicMaterial({ color: ROJO, toneMapped: false }), -0.27, 0.21, 0.165);
  // Luz de mano en la zapata
  pieza(new BoxGeometry(0.06, 0.05, 0.07), metal, 0.06, 0.45, 0);
  const foquito = new Group(); foquito.position.set(0.06, 0.585, 0.02); foquito.rotation.x = 0.06; camara.add(foquito);
  pieza(new RoundedBoxGeometry(0.42, 0.23, 0.07, 5, 0.03), grafito, 0, 0, 0, foquito);
  const tLuz = lienzo(336, 184, (x, w, h) => { x.fillStyle = "#fdf6e3"; x.fillRect(0, 0, w, h); x.fillStyle = "#ffffff"; for (let i = 0; i < 12; i++) for (let j = 0; j < 6; j++) { x.beginPath(); x.arc(22 + i * 26.5, 22 + j * 28, 9, 0, 7); x.fill(); } });
  const luzCara = lamina(tLuz, 0.37, 0.18, { r: 0.018 }); luzCara.position.z = 0.0365; foquito.add(luzCara);
  const tHalo = lienzo(128, 128, (x) => { const g = x.createRadialGradient(64, 64, 4, 64, 64, 64); g.addColorStop(0, "rgba(255,246,226,.75)"); g.addColorStop(0.3, "rgba(214,233,255,.3)"); g.addColorStop(1, "rgba(190,220,255,0)"); x.fillStyle = g; x.fillRect(0, 0, 128, 128); });
  const halo = new Mesh(new PlaneGeometry(1.5, 1.1), new MeshBasicMaterial({ map: tHalo, transparent: true, depthWrite: false, toneMapped: false })); halo.position.z = 0.06; halo.renderOrder = 3; foquito.add(halo);

  await respira();
  // Objetivo
  const obj = new Group(); obj.position.set(0.06, -0.01, 0.16); camara.add(obj);
  const perfil = [[0.27, 0], [0.285, 0.02], [0.285, 0.12], [0.268, 0.13], [0.268, 0.15], [0.292, 0.16], [0.292, 0.36], [0.278, 0.375], [0.278, 0.41], [0.268, 0.43], [0.243, 0.43], [0.235, 0.41], [0.18, 0.27]].map(([a, b]) => new Vector2(a, b));
  const barril = new Mesh(new LatheGeometry(perfil, 96), new MeshStandardMaterial({ color: "#1d2937", roughness: 0.34, metalness: 0.6, side: DoubleSide })); barril.rotation.x = Math.PI / 2; obj.add(barril);
  const dientes = new InstancedMesh(new BoxGeometry(0.009, 0.014, 0.15), goma, 90); const m4 = new Matrix4();
  for (let i = 0; i < 90; i++) { const a = (i / 90) * Math.PI * 2; m4.makeRotationZ(a - Math.PI / 2); m4.setPosition(Math.cos(a) * 0.294, Math.sin(a) * 0.294, 0.26); dientes.setMatrixAt(i, m4); } obj.add(dientes);
  const aro = new Mesh(new TorusGeometry(0.286, 0.006, 10, 96), azul); aro.position.z = 0.142; obj.add(aro);
  // Texto grabado alrededor del cristal
  const tAro = lienzo(1024, 1024, (x) => {
    x.translate(512, 512); x.font = "600 40px Poppins"; x.fillStyle = "#dbe9f8"; x.textAlign = "center"; x.textBaseline = "middle";
    const vuelta = (txt, r, ini) => { let a = ini; for (const ch of txt) { const w = x.measureText(ch).width + 7; a += w / 2 / r; x.save(); x.rotate(a); x.translate(0, -r); x.fillText(ch, 0, 0); x.restore(); a += w / 2 / r; } };
    const largo = (txt, r) => [...txt].reduce((s, ch) => s + x.measureText(ch).width + 7, 0) / r;
    const a = "POL MORERA", b = "VÍDEOS QUE VENDEN", R = 452; vuelta(a, R, -largo(a, R) / 2); vuelta(b, R, Math.PI - largo(b, R) / 2);
  });
  tAro.minFilter = LinearMipmapLinearFilter;
  const letras = new Mesh(new RingGeometry(0.182, 0.242, 96), new MeshBasicMaterial({ map: tAro, transparent: true, toneMapped: false, depthWrite: false })); letras.position.z = 0.413; letras.scale.setScalar(1); obj.add(letras);
  { const g = letras.geometry, p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 + p.getX(i) / 0.484, 0.5 + p.getY(i) / 0.484); }
  const fondoAro = new Mesh(new RingGeometry(0.178, 0.244, 96), new MeshStandardMaterial({ color: "#0c1219", roughness: 0.5, metalness: 0.3 })); fondoAro.position.z = 0.408; obj.add(fondoAro);
  // Diafragma: nueve láminas; el hueco es del mismo azul marino que la sección siguiente
  const iris = new Mesh(new CircleGeometry(0.186, 96), new ShaderMaterial({
    uniforms: { ab: { value: 0.5 }, hueco: { value: new Color(NAVY).convertLinearToSRGB() } },
    vertexShader: "varying vec2 p;void main(){p=position.xy/.186;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `precision highp float;varying vec2 p;uniform float ab;uniform vec3 hueco;
      void main(){float n=9.,k=6.2831853/n,giro=(1.-ab)*1.1,R=mix(.07,.86,ab);
        float d=-9.,id=0.;for(float i=0.;i<9.;i++){float a=i*k+giro;float e=dot(p,vec2(cos(a),sin(a)));if(e>d){d=e;id=i;}}
        float a=id*k+giro;float t=dot(p,vec2(-sin(a),cos(a)));float aa=fwidth(d);
        float g=.085+.09*smoothstep(-.7,.7,t)+.05*smoothstep(R,1.,d);
        vec3 c=vec3(g*.8,g*.98,g*1.25);c+=vec3(.16,.24,.34)*smoothstep(.02,0.,abs(d-R-.012));
        c*=1.-.65*smoothstep(.72,1.,length(p));
        c=mix(hueco,c,smoothstep(R-aa,R+aa,d));gl_FragColor=vec4(c,1.);}`,
  })); iris.position.z = 0.275; obj.add(iris);
  // Cristal: solo reflejos, con el tono azul-violeta del tratamiento antirreflejos
  const cristal = new Mesh(new SphereGeometry(0.46, 64, 24, 0, Math.PI * 2, 0, 0.53), new MeshStandardMaterial({ color: "#1b3350", roughness: 0.04, metalness: 1, transparent: true, opacity: 0.55, depthWrite: false }));
  cristal.rotation.x = Math.PI / 2; cristal.position.z = -0.045; obj.add(cristal);

  // Pantalla abatible mirando al frente, con clips reales
  const bisagra = new Group(); bisagra.position.set(0.52, -0.02, 0); camara.add(bisagra);
  pieza(new CylinderGeometry(0.03, 0.03, 0.46, 24), metal, 0.012, 0, 0.02, bisagra);
  const panel = new Group(); panel.position.set(0.37, 0, 0.03); bisagra.add(panel);
  pieza(new RoundedBoxGeometry(0.7, 0.55, 0.045, 5, 0.022), grafito, 0, 0, 0, panel);
  const vista = lamina(tMonitor, 0.64, 0.48, { r: 0.018 }); vista.position.z = 0.0245; vista.material.transparent = true; panel.add(vista);
  const tHud = lienzo(512, 384, () => {}); const hud = lamina(tHud, 0.64, 0.48); hud.position.z = 0.0275; panel.add(hud);
  let toma = 1, seg = -1;
  const pintaHud = (s) => {
    const { x } = tHud.userData; x.clearRect(0, 0, 512, 384); x.strokeStyle = "rgba(244,246,249,.85)"; x.lineWidth = 4;
    for (const [a, b, c, d] of [[24, 24, 1, 1], [488, 24, -1, 1], [24, 360, 1, -1], [488, 360, -1, -1]]) { x.beginPath(); x.moveTo(a + 40 * c, b); x.lineTo(a, b); x.lineTo(a, b + 32 * d); x.stroke(); }
    x.font = "600 25px Poppins"; x.textBaseline = "middle"; x.fillStyle = "rgba(13,27,42,.66)"; x.beginPath(); x.roundRect(40, 36, 142, 38, 19); x.roundRect(364, 36, 108, 38, 19); x.fill();
    x.fillStyle = ROJO; if (s % 2 === 0) { x.beginPath(); x.arc(62, 55, 8, 0, 7); x.fill(); }
    x.fillStyle = BLANCO; x.textAlign = "left"; x.fillText("00:" + String(s % 60).padStart(2, "0"), 82, 57); x.textAlign = "center"; x.fillText("Toma " + toma, 418, 57); tHud.needsUpdate = true;
  };
  pintaHud(0);

  await respira();
  // Reflejo de la cámara en la mesa: la misma cámara, del revés, vista a través de la superficie
  foquito.visible = false; const reflejo = new Group(), camaraR = camara.clone(true); reflejo.scale.y = -1; reflejo.add(camaraR); camaraR.traverse((o) => { if (o.material?.transparent) o.renderOrder = -4; }); plato.add(reflejo);

  // Profundidad: luces del plató fuera de foco y polvo en el haz (siempre detrás de Pol)
  const N = movil ? 34 : 80, pos = new Float32Array(N * 3), dat = new Float32Array(N * 4); let sem = 7; const rnd = () => ((sem = (sem * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < N; i++) { const lejos = i < 13; pos.set([(rnd() - 0.42) * (lejos ? 4.6 : 3.2), (rnd() - 0.36) * 1.9, lejos ? -2.4 - rnd() : -0.5 - rnd()], i * 3); dat.set(lejos ? [0.1 + rnd() * 0.16, 0.1 + rnd() * 0.13, rnd() * 6.28, i % 4 === 0 ? 1 : 0] : [0.006 + rnd() * 0.01, 0.25 + rnd() * 0.4, rnd() * 6.28, 0], i * 4); }
  const gP = new BufferGeometry(); gP.setAttribute("position", new BufferAttribute(pos, 3)); gP.setAttribute("dat", new BufferAttribute(dat, 4));
  const aire = new Points(gP, new ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, op: { value: 0 }, px: { value: 1 } },
    vertexShader: "attribute vec4 dat;uniform float t,px;varying float a,c,g;void main(){vec3 q=position;q.x+=sin(t*.09+dat.z)*.06;q.y+=sin(t*.07+dat.z*2.)*.05;vec4 m=modelViewMatrix*vec4(q,1.);gl_Position=projectionMatrix*m;gl_PointSize=min(180.,dat.x*px*4.33/-m.z);a=dat.y*(.75+.25*sin(t*.5+dat.z*3.));c=dat.w;g=step(.05,dat.x);}",
    fragmentShader: "precision highp float;uniform float op;varying float a,c,g;void main(){float d=length(gl_PointCoord-.5)*2.;float k=mix(smoothstep(1.,.0,d),smoothstep(1.,.86,d)*(.7+.3*smoothstep(.5,.95,d)),g);gl_FragColor=vec4(mix(vec3(.62,.81,1.),vec3(1.,.78,.5),c),k*a*op);}" }));
  aire.renderOrder = -5; aire.frustumCulled = false; plato.add(aire);

  await respira();
  // ═════════════ 2. CAPAS ═════════════
  const capas = new Group(); capas.visible = false; scene.add(capas);
  const W = 0.99, H = 1.76, px = 540, py = 960;
  const mesaLuz = new Group(); capas.add(mesaLuz);
  const T = (pinta) => lienzo(px, py, pinta);
  const pastilla = (x, txt, cx, cy, f, fondo, tinta, pad = 24) => { x.font = f; const w = x.measureText(txt).width + pad * 2, h = parseInt(f.match(/(\d+)px/)[1]) * 1.5; x.fillStyle = fondo; x.beginPath(); x.roundRect(cx - w / 2, cy - h / 2, w, h, 14); x.fill(); x.fillStyle = tinta; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(txt, cx, cy + 3); };
  const capa = [];
  { // el lugar
    const m = lamina(tFondo, W, H, { r: 0.07 }); const p = (W / H); m.u.uv4.value.set(0.5 - p / 2 + 0.06, 0, p, 1); capa.push(m);
  }
  capa.push(lamina(T((x) => { pastilla(x, "¿Qué 3 vídeos", 270, 160, "700 52px Poppins", AZUL, BLANCO); pastilla(x, "necesita tu negocio?", 270, 246, "700 41px Poppins", BLANCO, "#0d1b2a"); }), W, H, { r: 0.07 }));
  { const w = W * 1.3; const m = lamina(tPol, w, (w * 1280) / 1272); m.position.set(0.03, -H / 2 + (w * 1280) / 1272 / 2, 0); m.u.caja.value.set(-0.03, H / 2 - (w * 1280) / 1272 / 2, W / 2, H / 2); capa.push(m); }
  const tSub = T(() => {}); let palabra = "";
  const PAL = ["qué", "3 vídeos", "necesita", "tu negocio"];
  const pintaSub = (p) => { if (p === palabra) return; palabra = p; const { x } = tSub.userData; x.clearRect(0, 0, px, py); x.font = "700 52px Poppins"; x.textAlign = "center"; x.textBaseline = "middle"; x.shadowColor = "rgba(6,14,24,.7)"; x.shadowBlur = 16; x.shadowOffsetY = 4; x.fillStyle = BLANCO; x.fillText(p, 270, 694); x.shadowColor = "transparent"; tSub.needsUpdate = true; };
  pintaSub(PAL[3]);
  capa.push(lamina(tSub, W, H, { r: 0.07 }));
  capa.push(lamina(T((x) => { pastilla(x, "Pide tu propuesta gratis", 270, 872, "600 29px Poppins", AZUL, BLANCO, 34); x.fillStyle = "rgba(244,246,249,.45)"; x.beginPath(); x.roundRect(34, 928, 472, 6, 3); x.fill(); x.fillStyle = BLANCO; x.beginPath(); x.roundRect(34, 928, 150, 6, 3); x.fill(); }), W, H, { r: 0.07 }));
  capa.forEach((m, i) => { m.renderOrder = i; mesaLuz.add(m); });
  const foco = capa.map(() => 1), LEJOS = [-1.7, -0.85, 0, 2.2, 3], APAGA = [0.38, 0.16, 0.28, 0.1, 0.1];
  const ORDEN = [1, 2, 0, 3, 4]; // paso 1..5 → capa que se ilumina

  await respira();
  // 3 anuncios × 3 ganchos
  const nueve = new Group(); capas.add(nueve); const cartas = [];
  const COL = [AZUL, BLANCO, NAVY], TIN = [BLANCO, NAVY, BLANCO];
  const tG = COL.map((c, g) => lienzo(432, 768, (x) => pastilla(x, "Gancho " + (g + 1), 216, 116, "700 50px Poppins", c, TIN[g], 30)));
  for (let f = 0; f < 3; f++) for (let c = 0; c < 3; c++) {
    const g = new Group(), a = lamina(tAnuncios, W, H, { r: 0.07 }), b = lamina(tG[f], W, H, { r: 0.07 });
    a.u.uv4.value.set(c / 3, 0, 1 / 3, 1); b.position.z = 0.03; a.renderOrder = 10; b.renderOrder = 11; g.add(a, b); g.userData = { c, f, n: f * 3 + c }; nueve.add(g); cartas.push({ g, a, b });
  }

  // ── Vídeo de la pantalla ──
  const video = document.createElement("video"); video.muted = true; video.loop = true; video.playsInline = true; video.preload = "auto"; video.src = img + "monitor-1.mp4";
  if (!quieto) video.addEventListener("playing", () => { const t = new VideoTexture(video); t.colorSpace = NoColorSpace; t.minFilter = LinearFilter; vista.u.map.value = t; }, { once: true });

  // ═════════════ Estado y bucle ═════════════
  let VW = 1, VH = 1;
  const est = { momento: "plato", p: 0, paso: 0, caja: null, mx: 0, my: 0 };
  const s = { p: 0, paso: 0, mx: 0, my: 0, disparo: 0, ab: 0.5, luz: 1 };
  const medir = (w, h) => { VW = w; VH = h; renderer.setSize(w, h, false); };
  // Coloca el origen de la escena en el centro de una caja de la página (el alto de la caja = 2 unidades)
  const encuadra = (cx, cy, alto) => { cam.aspect = VW / VH; cam.zoom = alto / VH; cam.setViewOffset(VW, VH, VW / 2 - cx, VH / 2 - cy, VW, VH); cam.updateProjectionMatrix(); };

  const poseCamara = (x, y, z, e, ry, rx) => { camara.position.set(x, y, z); camara.scale.setScalar(e); camara.rotation.set(rx, ry, 0); };
  const pinta = (dt, t) => {
    const k = quieto ? 1e4 : 7;
    s.p = est.momento === "plato" ? amortigua(s.p, est.p, dt, k * 0.85) : est.p;
    s.paso = amortigua(s.paso, est.paso, dt, quieto ? 1e4 : 3.4); s.mx = amortigua(s.mx, est.mx, dt, k * 0.6); s.my = amortigua(s.my, est.my, dt, k * 0.6);
    s.disparo = Math.max(0, s.disparo - dt * 2.6);
    const golpe = s.disparo > 0 ? Math.sin(clamp(1 - s.disparo) * Math.PI) : 0;
    const c = est.caja, cx = c.x + c.w / 2, cy = c.y + c.h / 2, alto = Math.min(c.h, c.w * (c.rel ?? 1));
    plato.visible = est.momento !== "capas"; capas.visible = !plato.visible;
    const sg = Math.floor(t); if (plato.visible && sg !== seg) { seg = sg; pintaHud(sg); piloto.material.color.set(sg % 2 ? "#5a1f1c" : ROJO); }

    if (est.momento === "plato") {
      const p = s.p, a = tramo(p, 0, 0.5), b = tramo(p, 0.4, 1), _ = 0;
      pol.visible = mesa.visible = a < 0.995; foquito.visible = false; clave.intensity = 1.7; const sale = 1 - tramo(p, 0.16, 0.42); pol.u.op.value = sale; pol.u.des.value = tramo(p, 0.015, 0.22) * 1.1; pol.position.set(0.1 + s.mx * 0.012 + a * 0.1, 0.03 - a * 0.12, -0.42);
      const suelo = -0.815 - tramo(p, 0.3, 0.6) * 1.4; mesa.position.y = suelo - 0.025; tablero.material.uniforms.op.value = sombra.material.opacity = sale;
      polRef.visible = reflejo.visible = sale > 0.01 && a < 0.5; polRef.u.op.value = 0.5 * sale; polRef.position.set(pol.position.x, 2 * suelo - pol.position.y, pol.position.z);
      sombra.position.x = -0.3; sombra.position.z = 0.3; sombra.scale.set(1.75, 0.66, 1);
      poseCamara(mix(-0.38, 0, a), mix(-0.539, 0, a), mix(0.3, 0, a), mix(0.92, 0.95, a), mix(0.17, 0, a) + s.mx * 0.1 * (1 - b), s.my * 0.05 * (1 - b) * a);
      reflejo.position.y = 2 * suelo; camaraR.position.copy(camara.position); camaraR.rotation.copy(camara.rotation); camaraR.scale.copy(camara.scale);
      aire.visible = sale > 0.01; aire.material.uniforms.op.value = sale * (est.todas ? 0 : tramo(t, 0.2, 2.4)); aire.material.uniforms.t.value = t; aire.position.x = -s.mx * 0.05;
      plato.rotation.set(0.085 * (1 - a), s.mx * 0.035 * (1 - a), 0);
      s.ab = mix(0.46, 1, tramo(p, 0.3, 0.75)) * (1 - golpe * 0.95);
      cristal.material.opacity = 0.55 * (1 - tramo(p, 0.45, 0.72)); hud.u.op.value = 1;
      // El centro de la vista pasa de la caja al hueco del diafragma, y se entra
      const z = Math.exp(b * b * Math.log(34)), ox = 0.06 * 0.95, oy = -0.01 * 0.95, lento = 1 + 0.035 * tramo(t, 0, 16) * (1 - a), esc = mix(alto, Math.min(VH, VW * 1.2), a) * z * lento;
      aire.material.uniforms.px.value = (esc / 2) * renderer.getPixelRatio();
      encuadra(mix(cx, VW / 2, a) - (ox * b * esc) / 2, mix(cy, VH / 2, a) + (oy * b * esc) / 2, esc);
    } else if (est.momento === "cierre") {
      pol.visible = polRef.visible = reflejo.visible = aire.visible = mesa.visible = false; plato.rotation.set(0, 0, 0);
      const enc = tramo(est.p, 0.3, 0.75); foquito.visible = true; luzCara.u.luz.value = mix(0.12, 1, enc); halo.material.opacity = enc * 0.75; clave.intensity = mix(0.5, 1.9, enc);
      poseCamara(-0.22, Math.sin(t * 0.5) * 0.01 - 0.04, 0, 1.02, s.mx * 0.42 - 0.12, s.my * 0.26); s.ab = mix(0.02, 0.72, tramo(est.p, 0.15, 0.8)) * (1 - golpe * 0.95);
      cristal.material.opacity = 0.55; encuadra(cx, cy, alto);
    } else {
      const q = s.paso, ex = tramo(q, 0.25, 1) * (1 - tramo(q, 5.02, 5.4)), nu = tramo(q, 5.38, 5.94), llega = tramo(est.entra ?? 1, 0, 1);
      mesaLuz.visible = nu < 0.02; nueve.visible = !mesaLuz.visible;
      const giro = -0.8 * ex, sep = 0.42 * ex, e = mix(1.08, movil ? 0.72 : 0.82, ex) * mix(0.5, 1, llega);
      mesaLuz.rotation.set(0.1 * ex + s.my * 0.08, giro + s.mx * 0.14, 0); mesaLuz.scale.setScalar(e); mesaLuz.position.set((movil ? 0.1 : 0.16) * ex, 0, 0);
      const act = !est.todas && q > 0.5 && q < 5.5 ? ORDEN[Math.round(q) - 1] : -1;
      capa.forEach((m, i) => {
        foco[i] = amortigua(foco[i], act < 0 || act === i ? 1 : 0, dt, quieto ? 1e4 : 9);
        const f = act === i ? 1 : 0; m.position.z = LEJOS[i] * sep + 0.004 * i; const q0 = (1 - foco[i]) * ex; m.u.op.value = llega; m.u.luz.value = 1 - q0 * APAGA[i]; m.u.des.value = q0 * (i === 0 ? 0.55 : i === 2 ? 0.4 : 0); m.u.marco.value = i === 2 ? 0 : ex * (i ? 0.75 : 0.3) * (0.4 + 0.6 * f);
      });
      capa[2].u.corte.value = 1 - tramo(ex, 0, 0.35);
      pintaSub(quieto ? PAL[3] : PAL[Math.floor(t * 2.2) % PAL.length]);
      const sepX = 1.12, sepY = 1.92, esc = 0.335;
      cartas.forEach(({ g, a, b }) => {
        const { c, f, n } = g.userData, r = tramo(nu, n * 0.045, 0.6 + n * 0.045), cen = Math.sin(r * Math.PI);
        g.position.set((c - 1) * sepX * esc * r, (1 - f) * sepY * esc * r, cen * 0.3 - n * 0.001); g.scale.setScalar(mix(1.08, esc, tramo(nu, 0, 0.55)));
        g.rotation.y = (1 - r) * 0 + cen * (c - 1) * 0.7; g.rotation.x = cen * (f - 1) * -0.4; const v = n === 0 ? 1 : tramo(nu, 0.02, 0.1); a.u.op.value = b.u.op.value = v;
      });
      nueve.rotation.set(s.my * 0.12, s.mx * 0.22, 0);
      encuadra(cx, cy, alto);
    }
    iris.material.uniforms.ab.value = clamp(s.ab, 0.02, 1);
    renderer.render(scene, cam);
  };

  let raf = 0, ant = 0, activo = false, t = 0, lentos = 0, cuenta = 0;
  const bucle = (ms) => {
    raf = activo ? requestAnimationFrame(bucle) : 0; const bruto = (ms - ant) / 1000, dt = Math.min(0.05, bruto || 0.016); ant = ms; t += dt; pinta(dt, t);
    // Si el equipo no llega, baja la resolución una vez en lugar de ir a tirones
    if (++cuenta > 20 && bruto > 0.03 && bruto < 0.3) { if (++lentos === 40) renderer.setPixelRatio(1); }
  };
  // Sombreadores y texturas, listos antes del primer fotograma
  await respira(); await renderer.compileAsync(scene, cam);
  for (const x of [tPol, tFondo, tAnuncios, tMonitor, tLuz, tHalo, tAro, tHud, tSombra]) { await respira(); renderer.initTexture(x); }
  await respira();
  return {
    medir, est,
    activa(v) { if (v === activo) return; activo = v; if (v) { ant = performance.now(); raf ||= requestAnimationFrame(bucle); video.play().catch(() => {}); } else { cancelAnimationFrame(raf); raf = 0; video.pause(); } },
    dispara() { if (s.disparo > 0.2) return; s.disparo = 1; toma++; seg = -1; },
    primera() { pinta(0.016, 0); },
    // Solo para generar las imágenes fijas (?fijas)
    foto(momento, p, paso, w, h, rel) { medir(w, h); Object.assign(est, { momento, p, paso, caja: { x: 0, y: 0, w, h, rel }, mx: 0, my: 0, todas: true }); pinta(1, 0); pinta(1, 0); return canvas.toDataURL("image/png"); },
    info: () => ({ llamadas: renderer.info.render.calls, triangulos: renderer.info.render.triangles, dpr: renderer.getPixelRatio() }),
  };
}
