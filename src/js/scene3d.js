// The 3D scene behind every page (Three.js): a bright sky with soft clouds in 3 drifting
// layers, a grassy rolling hill with real blades that sway, sunlight with soft shadows, and
// the desktop files: chunky voxel versions of the pixel icons that float, bob and cast
// shadows on the grass.
//
// Two canvases share one scene. The back canvas draws everything behind the page's HTML;
// the front canvas draws only the "front" files, so they can overlap the home computer and
// the CDs. Front files still cast their shadows in the back canvas.

import * as THREE from 'three';
import { iconParts } from './pixelart.js';
import { reducedMotion, rng } from './ui.js';

const FRONT = 1;                       // layer for files drawn in front of the HTML
const FOV = 38;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Ground height: gentle bumps near the camera, a big rolling hill rising behind. */
export function hill(x, z) {
  const far = smooth(-6, -55, z);
  const crest = 4.6 * far + 1.7 * far * Math.sin(x * 0.045 + 0.6) + 0.8 * far * Math.sin(x * 0.11 - 1.2);
  const near = 0.22 * Math.sin(x * 0.21) * Math.cos(z * 0.17) + 0.12 * Math.sin(x * 0.5 + z * 0.3);
  return crest + near * (1 - far * 0.6) - 0.25;
}

/* ---------- textures drawn on canvases ---------- */
function grassTexture() {
  const N = 512, c = document.createElement('canvas');
  c.width = c.height = N;
  const x = c.getContext('2d');
  x.fillStyle = '#16302a'; x.fillRect(0, 0, N, N);   // night: dark blue-green, a few moonlit blades
  const G = ['#10261f', '#1b3d31', '#24493c', '#0d1f19', '#2e5a4a', '#173529'];
  for (let i = 0; i < 14000; i++) {
    const px = Math.random() * N, py = Math.random() * N, l = 3 + Math.random() * 8, a = -Math.PI / 2 + (Math.random() - 0.5) * 0.9;
    x.strokeStyle = G[(Math.random() * G.length) | 0];
    x.lineWidth = 0.8 + Math.random() * 1.2;
    x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke();
    // wrap so it tiles
    if (px < 10 || px > N - 10 || py < 10 || py > N - 10) {
      x.beginPath(); x.moveTo((px + N / 2) % N, (py + N / 2) % N); x.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(70, 50);
  return t;
}

function cloudTexture(seed) {
  const W = 512, H = 256, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  let s = seed;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const puffs = 22 + Math.floor(r() * 12);
  for (let i = 0; i < puffs; i++) {
    const t = i / puffs, px = W * (0.12 + 0.76 * r()), base = H * 0.72;
    const rad = H * (0.12 + 0.2 * r()) * (1 - Math.abs(t - 0.5));
    const py = base - rad * (0.4 + 0.9 * r());
    const g = x.createRadialGradient(px, py, rad * 0.1, px, py, rad);
    g.addColorStop(0, 'rgba(62,76,122,0.9)'); g.addColorStop(0.6, 'rgba(48,60,102,0.62)'); g.addColorStop(1, 'rgba(40,52,92,0)');
    x.fillStyle = g; x.beginPath(); x.arc(px, py, rad, 0, Math.PI * 2); x.fill();
  }
  // moonlit edges on the upper-left (the moon's side), a darker underside
  x.globalCompositeOperation = 'source-atop';
  const lit = x.createLinearGradient(0, 0, W * 0.6, H * 0.7);
  lit.addColorStop(0, 'rgba(205,218,255,0.62)'); lit.addColorStop(0.35, 'rgba(150,170,230,0.18)'); lit.addColorStop(0.6, 'rgba(0,0,0,0)');
  x.fillStyle = lit; x.fillRect(0, 0, W, H);
  const sh = x.createLinearGradient(0, H * 0.35, 0, H * 0.8);
  sh.addColorStop(0, 'rgba(10,16,40,0)'); sh.addColorStop(1, 'rgba(10,16,40,0.45)');
  x.fillStyle = sh; x.fillRect(0, 0, W, H);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function blobTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, 'rgba(0,0,0,0.55)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

/* ---------- voxel icons ---------- */
const VOX = 0.062;
function voxelPart({ canvas, depth = 3, z = 0, anim }) {
  const { width: w, height: h } = canvas;
  const copy = document.createElement('canvas');   // read the pixels from a copy made for reading
  copy.width = w; copy.height = h;
  const cx = copy.getContext('2d', { willReadFrequently: true });
  cx.drawImage(canvas, 0, 0);
  const d = cx.getImageData(0, 0, w, h).data;
  const cells = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (d[i + 3] > 128) cells.push([x, y, d[i], d[i + 1], d[i + 2]]);
  }
  const geo = new THREE.BoxGeometry(VOX, VOX, VOX * depth);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.02, emissive: new THREE.Color(0x000000) });
  // glow: each voxel lights itself a little in its own colour, plus a soft blue rim light on the edges
  const u = { uGlow: { value: 0.2 }, uRim: { value: 0.55 }, uRimColor: { value: new THREE.Color(0x9fd4ff) } };
  mat.userData.u = u;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = 'uniform float uGlow; uniform float uRim; uniform vec3 uRimColor;\n' + sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      { float rimK = 1.0 - clamp(dot(normalize(geometryNormal), normalize(geometryViewDir)), 0.0, 1.0);
        totalEmissiveRadiance += diffuseColor.rgb * uGlow + uRimColor * pow(rimK, 1.6) * uRim; }`);
  };
  const mesh = new THREE.InstancedMesh(geo, mat, cells.length);
  const m = new THREE.Matrix4(), col = new THREE.Color();
  cells.forEach(([x, y, r, g, b], k) => {
    m.makeTranslation((x - w / 2 + 0.5) * VOX, (h / 2 - y - 0.5) * VOX, z * VOX);
    mesh.setMatrixAt(k, m);
    // pure black outlines read better as a very dark grey in 3D
    const dark = r + g + b < 30;
    col.setRGB(dark ? 0.09 : r / 255, dark ? 0.09 : g / 255, dark ? 0.1 : b / 255, THREE.SRGBColorSpace);
    mesh.setColorAt(k, col);
  });
  mesh.castShadow = true;
  mesh.userData.anim = anim;
  return mesh;
}

// the coloured halo behind each icon (additive, so it reads as light)
let haloTex = null;
function haloTexture() {
  if (haloTex) return haloTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,.55)'); g.addColorStop(0.6, 'rgba(255,255,255,.12)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  haloTex = new THREE.CanvasTexture(c); haloTex.colorSpace = THREE.SRGBColorSpace;
  return haloTex;
}
const HALO = { zip: 0xffc94a, notepad: 0x7cc8ff, vaultzip: 0x6f9bff, exe: 0xffd35a, cddrive: 0xbfe2ff, camera: 0x6fb2ff, bin: 0x9dffc4, crt: 0x6fb2ff, musiccd: 0xd9a8ff, mail: 0x9fd4ff, padlock: 0xffd24a };

function buildIcon(name) {
  const g = new THREE.Group();
  for (const p of iconParts(name)) g.add(voxelPart(p));
  return g;
}

/* ---------- the scene ---------- */
export function initScene({ back, front }) {
  const phone = innerWidth < 700;
  const dpr = Math.min(devicePixelRatio || 1, phone ? 1.5 : 2);
  const make = (canvas, alpha) => {
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha, powerPreference: 'high-performance' });
    r.setPixelRatio(dpr);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    if (alpha) r.setClearColor(0x000000, 0);
    return r;
  };
  const rBack = make(back, false), rFront = make(front, true);
  rBack.shadowMap.enabled = true;
  rBack.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x0d1736, 45, 175);   // night haze
  const camera = new THREE.PerspectiveCamera(FOV, innerWidth / innerHeight, 0.1, 600);
  const camFront = camera.clone();
  camFront.layers.set(FRONT);
  const BASE = new THREE.Vector3(0, 1.75, 10), LOOK = new THREE.Vector3(0, 1.95, 0);
  camera.position.copy(BASE); camera.lookAt(LOOK);

  // sky (night): the moon sits upper left; its direction also aims the moonlight and its shadows
  const sunDir = new THREE.Vector3(-0.33, 0.25, -0.91).normalize();
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(420, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
      uniforms: { zenith: { value: new THREE.Color('#0a1230') }, mid: { value: new THREE.Color('#121c46') }, horizon: { value: new THREE.Color('#1c2a5c') }, sun: { value: sunDir } },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform vec3 zenith; uniform vec3 mid; uniform vec3 horizon; uniform vec3 sun; varying vec3 vDir;
        void main(){ float h = clamp(vDir.y, -0.1, 1.0);
          vec3 c = mix(horizon, mid, smoothstep(0.0, 0.18, h)); c = mix(c, zenith, smoothstep(0.18, 0.75, h));
          c += vec3(0.22, 0.3, 0.55) * exp(-h * h / 0.0025) * 0.55;                       // faint glow along the horizon
          float s = max(dot(normalize(vDir), sun), 0.0); c += vec3(0.5, 0.58, 0.85) * (pow(s, 60.0) * 0.22 + pow(s, 7.0) * 0.07);   // moon halo in the air
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  scene.add(sky);

  // stars: three layers (tiny, small, a few bright ones), each twinkling on its own clock (0.3 → 1, 2–6 s);
  // the bright ones throw a little 4-point sparkle now and then. They keep twinkling under reduced motion.
  const starT = { value: 0 };
  const starLayer = (n, size, bright, seed) => {
    const rr = rng(seed), pos = [], ph = [], per = [], sz = [], br = [];
    for (let i = 0; i < n; i++) {
      const th = (rr() - 0.5) * 1.7, el = 0.015 + Math.pow(rr(), 0.85) * 0.42;
      pos.push(Math.sin(th) * Math.cos(el) * 400, Math.sin(el) * 400, -Math.cos(th) * Math.cos(el) * 400);
      ph.push(rr() * 6.283); per.push(2 + rr() * 4); sz.push(size * (0.7 + rr() * 0.6)); br.push(bright);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aPhase', new THREE.Float32BufferAttribute(ph, 1));
    g.setAttribute('aPeriod', new THREE.Float32BufferAttribute(per, 1));
    g.setAttribute('aSize', new THREE.Float32BufferAttribute(sz, 1));
    g.setAttribute('aBright', new THREE.Float32BufferAttribute(br, 1));
    const pts = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, toneMapped: false, blending: THREE.AdditiveBlending,
      uniforms: { uT: starT, uPR: { value: dpr } },
      vertexShader: `attribute float aPhase; attribute float aPeriod; attribute float aSize; attribute float aBright; uniform float uT; uniform float uPR;
        varying float vA; varying float vSpark; varying float vBright;
        void main(){ vA = mix(0.3, 1.0, 0.5 + 0.5 * sin(uT * 6.2831 / aPeriod + aPhase)); vBright = aBright;
          vSpark = aBright > 0.5 ? pow(max(0.0, sin(uT * 0.45 + aPhase * 3.0)), 24.0) : 0.0;
          gl_PointSize = aSize * uPR * (1.0 + 1.8 * vSpark);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying float vA; varying float vSpark; varying float vBright;
        void main(){ vec2 p = gl_PointCoord - 0.5; float d = length(p); float core = smoothstep(0.5, 0.0, d);
          float a = vBright > 0.5 ? max(pow(core, 4.0), (smoothstep(0.05, 0.0, abs(p.x)) + smoothstep(0.05, 0.0, abs(p.y))) * smoothstep(0.5, 0.05, d) * vSpark) : pow(core, 2.2);
          gl_FragColor = vec4(0.93, 0.95, 1.0, a * vA); }`,
    }));
    pts.renderOrder = -2;   // behind the clouds
    scene.add(pts);
  };
  starLayer(phone ? 700 : 1500, 2.2, 0, 11);
  starLayer(phone ? 220 : 420, 3.4, 0, 23);
  starLayer(phone ? 18 : 30, 9, 1, 37);

  // the moon: a big soft disc with a glow halo, upper left (it can wink)
  const moonCanvas = document.createElement('canvas'); moonCanvas.width = moonCanvas.height = 512;
  { const x = moonCanvas.getContext('2d'), c = 256, R = 62;
    const halo = x.createRadialGradient(c, c, R * 0.9, c, c, 256);
    halo.addColorStop(0, 'rgba(200,215,255,0.55)'); halo.addColorStop(0.25, 'rgba(160,185,255,0.16)'); halo.addColorStop(1, 'rgba(120,150,255,0)');
    x.fillStyle = halo; x.fillRect(0, 0, 512, 512);
    const disc = x.createRadialGradient(c - R * 0.3, c - R * 0.35, R * 0.1, c, c, R);
    disc.addColorStop(0, '#fbf7ea'); disc.addColorStop(0.75, '#e9e3d2'); disc.addColorStop(1, '#cfc8b6');
    x.fillStyle = disc; x.beginPath(); x.arc(c, c, R, 0, Math.PI * 2); x.fill();
    const rm = rng(5);
    for (let i = 0; i < 14; i++) { const a = rm() * 6.28, d = Math.sqrt(rm()) * R * 0.78, cr = 4 + rm() * 11;
      x.fillStyle = `rgba(150,145,130,${0.12 + rm() * 0.14})`; x.beginPath(); x.arc(c + Math.cos(a) * d, c + Math.sin(a) * d, cr, 0, 6.28); x.fill(); } }
  const moonTex = new THREE.CanvasTexture(moonCanvas); moonTex.colorSpace = THREE.SRGBColorSpace;
  const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonTex, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
  moon.scale.setScalar(phone ? 150 : 130);
  // placed by screen position (upper left, clear of the header), so it's in view on any screen shape
  const placeMoon = () => {
    const v = new THREE.Vector3(innerWidth < 700 ? -0.5 : -0.56, innerWidth < 700 ? 0.8 : 0.76, 0.5).unproject(camera).sub(camera.position).normalize();
    moon.position.copy(camera.position).add(v.multiplyScalar(380));
  };
  camera.updateMatrixWorld(); placeMoon();
  moon.renderOrder = -1;
  scene.add(moon);
  let wink = -1;

  // clouds: 3 layers drifting left (loops of 140 s, 90 s, 60 s), far to near
  const cloudTex = [1, 7, 13, 29, 41].map(cloudTexture);
  const layers = [
    { z: -300, y: [34, 70], w: [70, 110], n: 6, loop: 140, op: 0.85 },
    { z: -220, y: [24, 52], w: [50, 80], n: 6, loop: 90, op: 0.92 },
    { z: -150, y: [16, 36], w: [34, 56], n: 5, loop: 60, op: 0.96 },
    { z: -330, y: [82, 104], w: [90, 140], n: 3, loop: 210, op: 0.55, thin: true },    // thin wisps across the moon
  ].map((L, li) => {
    const span = -L.z * Math.tan((FOV * Math.PI) / 360) * 2 * (innerWidth / innerHeight) * 1.5 + 160;
    const sprites = [];
    for (let i = 0; i < L.n; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex[(i + li * 2) % cloudTex.length], transparent: true, depthWrite: false, fog: false, toneMapped: false, opacity: L.op }));
      const w = L.w[0] + Math.random() * (L.w[1] - L.w[0]);
      sp.scale.set(w, L.thin ? w / 6 : w / 2, 1);
      sp.position.set(-span / 2 + (span * (i + Math.random() * 0.6)) / L.n, L.y[0] + Math.random() * (L.y[1] - L.y[0]), L.z + Math.random() * 20);
      scene.add(sp);
      sprites.push(sp);
    }
    return { ...L, span, sprites, speed: span / L.loop };
  });

  // the hill
  const geo = new THREE.PlaneGeometry(320, 240, 200, 150);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, -95);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, hill(pos.getX(i), pos.getZ(i)));
  geo.computeVertexNormals();
  const grassMap = grassTexture();
  grassMap.anisotropy = rBack.capabilities.getMaxAnisotropy();
  const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: grassMap, roughness: 1, color: 0xe6ffd6 }));
  ground.receiveShadow = true;
  scene.add(ground);

  // grass blades near the camera: one tapered blade, instanced, swaying in the wind
  const blade = new THREE.BufferGeometry();
  const bw = 0.03;
  blade.setAttribute('position', new THREE.Float32BufferAttribute([-bw, 0, 0, bw, 0, 0, -bw * 0.6, 0.5, 0, bw * 0.6, 0.5, 0, 0, 1, 0], 3));
  blade.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  blade.setAttribute('color', new THREE.Float32BufferAttribute([0.5, 0.62, 0.45, 0.5, 0.62, 0.45, 0.8, 0.9, 0.7, 0.8, 0.9, 0.7, 1.15, 1.2, 1], 3));
  blade.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4]);
  const wind = { value: 0 };
  const bladeMat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, vertexColors: true, roughness: 0.9 });
  bladeMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = wind;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 wp = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      float sway = sin(uTime * 1.5 + wp.x * 0.35 + wp.z * 0.22) * 0.6 + sin(uTime * 2.6 + wp.x * 0.9) * 0.25;
      transformed.x += sway * position.y * position.y * 0.2;
      transformed.z += sway * position.y * position.y * 0.1;`);
  };
  const count = phone ? 9000 : 36000;
  const blades = new THREE.InstancedMesh(blade, bladeMat, count);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), p3 = new THREE.Vector3(), c3 = new THREE.Color();
  const GREENS = ['#1f5038', '#25603f', '#2d6e4b', '#18432f', '#357c58'].map((h) => new THREE.Color(h));   // night grass: dark blue-green
  for (let i = 0; i < count; i++) {
    const z = 9 - Math.pow(Math.random(), 1.4) * 34;
    const half = 5 + (10 - z) * 0.48;
    const x = (Math.random() * 2 - 1) * half;
    p3.set(x, hill(x, z) - 0.02, z);
    e.set((Math.random() - 0.5) * 0.35, Math.random() * Math.PI, (Math.random() - 0.5) * 0.35);
    q.setFromEuler(e);
    const h = 0.16 + Math.random() * 0.3;
    sc.set(1, h, 1);
    m4.compose(p3, q, sc);
    blades.setMatrixAt(i, m4);
    blades.setColorAt(i, c3.copy(GREENS[i % GREENS.length]));
  }
  blades.receiveShadow = true;
  scene.add(blades);

  // light
  scene.add(new THREE.HemisphereLight(0x3a6872, 0x0b1712, 0.8));    // cool night sky (a little teal), dark ground
  const sunLight = new THREE.DirectionalLight(0xcfe0f2, 1.45);        // moonlight: soft, cool, from the upper left
  // the screens' blue glow spilling onto the grass in front of them
  const spill = new THREE.PointLight(0x6a9bff, 4, 9, 1.6);
  spill.position.set(0, 1.4, 4.6);
  scene.add(spill);
  sunLight.position.copy(sunDir).multiplyScalar(30).add(new THREE.Vector3(0, 0, 2));
  sunLight.target.position.set(0, 0, 0);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(phone ? 1024 : 2048, phone ? 1024 : 2048);
  Object.assign(sunLight.shadow.camera, { left: -16, right: 16, top: 14, bottom: -14, near: 1, far: 80 });
  sunLight.shadow.bias = -0.0006;
  sunLight.shadow.normalBias = 0.02;
  sunLight.shadow.camera.layers.enable(FRONT);   // front files cast shadows too
  sunLight.layers.enable(FRONT);
  scene.add(sunLight, sunLight.target);
  scene.children.filter((o) => o.isHemisphereLight).forEach((l) => l.layers.enable(FRONT));

  /* ---------- the desktop files ---------- */
  const blob = blobTexture();
  const files = new Map();     // id → { def, group, lift, parts, shadow, home: Vector3, ... }
  let page = null, defs = [];

  const worldAt = (nx, ny, depth) => {
    const v = new THREE.Vector3(nx, ny, 0.5).unproject(camera).sub(camera.position).normalize();
    return camera.position.clone().add(v.multiplyScalar(depth));
  };

  function placeAll() {
    camera.position.copy(BASE); camera.lookAt(LOOK); camera.updateMatrixWorld();
    placeMoon();
    for (const f of files.values()) {
      const d = f.def, narrow = innerWidth / innerHeight < 0.8;
      const [nx, ny, depth] = narrow && d.mobile ? d.mobile : [d.nx, d.ny, d.depth];
      const p = worldAt(nx, ny, depth);
      p.y = Math.max(p.y, hill(p.x, p.z) + 0.55 * f.size);
      f.home.copy(p);
      f.group.position.copy(p);
      f.groundY = hill(p.x, p.z) + 0.02;
    }
  }

  function setFiles(list) {
    for (const f of files.values()) { scene.remove(f.group, f.shadow); }
    files.clear();
    defs = list;
    for (const d of list) {
      const group = new THREE.Group(), lift = new THREE.Group(), icon = buildIcon(d.icon);
      const size = d.size || 1.35;
      icon.scale.setScalar(size / (24 * VOX));
      lift.add(icon); group.add(lift);
      const layer = d.front ? FRONT : 0;
      icon.traverse((o) => { if (o.isMesh) { o.layers.set(layer); } });
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTexture(), color: HALO[d.icon] ?? 0x9fd4ff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.5, fog: false }));
      halo.scale.setScalar(size * 2.3);
      halo.position.z = -0.25 * size;
      halo.layers.set(layer);
      halo.renderOrder = -1;
      lift.add(halo);
      const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false, opacity: 0.7 }));
      shadow.rotation.x = -Math.PI / 2;
      scene.add(group, shadow);
      const parts = icon.children;
      files.set(d.id, {
        def: d, group, lift, icon, parts, shadow, halo, size, layer, home: new THREE.Vector3(), groundY: 0,
        phase: Math.random() * Math.PI * 2, period: 5 + Math.random() * 4, amp: 6 + Math.random() * 4, rotAmp: 1 + Math.random() * 2,
        hover: 0, hoverT: 0, sel: 0, zoom: null,
      });
    }
    placeAll();
  }

  /* ---------- per-frame ---------- */
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  addEventListener('pointermove', (e) => {
    mouse.tx = (e.clientX / innerWidth) * 2 - 1;
    mouse.ty = (e.clientY / innerHeight) * 2 - 1;
  }, { passive: true });
  const listeners = new Set();
  const pxToWorld = (depth) => (2 * depth * Math.tan((FOV * Math.PI) / 360)) / innerHeight;
  let last = performance.now(), t = 0, running = true;

  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    if (document.hidden) { last = now; return; }
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    t += dt;
    const calm = reducedMotion();
    wind.value = calm ? 0 : t;
    starT.value = t;                         // stars twinkle even with reduced motion
    if (wink >= 0) { wink += dt; const k = wink < 0.35 ? Math.abs(Math.sin((wink / 0.35) * Math.PI)) : 0; moon.scale.y = moon.scale.x * (1 - 0.85 * k); if (wink >= 0.35) wink = -1; }

    // mouse parallax: the camera drifts a little; near files shift more than far ones
    mouse.x += (mouse.tx - mouse.x) * Math.min(1, dt * 3);
    mouse.y += (mouse.ty - mouse.y) * Math.min(1, dt * 3);
    camera.position.set(BASE.x - mouse.x * 0.35, BASE.y + mouse.y * 0.12, BASE.z);
    camera.lookAt(LOOK);

    for (const L of layers) for (const sp of L.sprites) {
      if (!calm) sp.position.x -= L.speed * dt;
      if (sp.position.x < -L.span / 2 - sp.scale.x / 2) sp.position.x += L.span + sp.scale.x;
    }

    for (const f of files.values()) {
      const depth = f.home.distanceTo(BASE);
      const w = pxToWorld(depth);
      f.hover += ((f.hoverT ? 1 : 0) - f.hover) * Math.min(1, dt * 14);
      const bob = calm ? 0 : Math.sin((t * Math.PI * 2) / f.period + f.phase) * f.amp * w;
      if (!f.zoom) {
        f.group.position.set(f.home.x, f.home.y + bob, f.home.z);
        f.group.rotation.set(0, Math.sin(t * 0.4 + f.phase) * 0.12, calm ? 0 : Math.sin((t * Math.PI * 2) / (f.period * 1.3) + f.phase) * THREE.MathUtils.degToRad(f.rotAmp));
      }
      f.lift.position.y = f.hover * 10 * w;
      // glow on hover, navy tint when selected
      const em = f.sel > 0 ? 0x1a3fb0 : 0x00b3ff, ei = f.sel > 0 ? 0.6 : f.hover * 0.28;
      for (const p of f.parts) { p.material.emissive.setHex(em); p.material.emissiveIntensity = ei; p.material.userData.u.uGlow.value = 0.2 + f.hover * 0.25; p.material.userData.u.uRim.value = 0.55 + f.hover * 0.6; }
      // the halo breathes slowly and blazes on hover
      f.halo.material.opacity = 0.62 + (calm ? 0 : Math.sin(t * 1.4 + f.phase) * 0.12) + f.hover * 0.38;
      f.halo.scale.setScalar(f.size * (2.7 + f.hover * 0.6));
      f.halo.visible = !f.zoom;
      if (f.sel > 0) f.sel -= dt;
      // idle details
      for (const p of f.parts) {
        const a = p.userData.anim;
        if (!a || calm) continue;
        if (a === 'tray') { const k = Math.max(0, Math.sin(t * 0.9 + f.phase)); p.position.z = k * 9 * VOX; p.position.y = -k * 1.5 * VOX; }
        else if (a === 'flash') p.material.emissive.setHex(0xffffff), (p.material.emissiveIntensity = (Math.sin(t * 1.6 + f.phase) > 0.97 ? 2.5 : 0) + f.hover * 0.28);
        else if (a === 'lid') { p.rotation.z = Math.sin(t * 7) * 0.08 * Math.max(0, Math.sin(t * 0.7 + f.phase) - 0.6) * 2.5; p.position.y = Math.abs(p.rotation.z) * 0.4; }
        else if (a === 'screen') { p.material.emissive.setHex(0x3d7bff); p.material.emissiveIntensity = 0.9 + (Math.random() < 0.06 ? 0.5 : 0) + f.hover * 0.3; }
        else if (a === 'spin') p.rotation.z -= dt * 0.8;
      }
      // the soft contact shadow on the grass grows/shrinks with the bob
      const height = f.group.position.y - f.groundY;
      const s = f.size * (1.05 - Math.min(0.5, height * 0.12));
      f.shadow.position.set(f.group.position.x + 0.25, f.groundY, f.group.position.z + 0.15);
      f.shadow.scale.set(s * 1.3, s * 0.7, 1);
      f.shadow.material.opacity = Math.max(0.15, 0.65 - height * 0.1);
      f.shadow.visible = !f.zoom;
    }

    rBack.render(scene, camera);
    camFront.position.copy(camera.position); camFront.quaternion.copy(camera.quaternion);
    rFront.render(scene, camFront);
    for (const fn of listeners) fn();
  }

  function resize() {
    const w = innerWidth, h = innerHeight;
    rBack.setSize(w, h, false); rFront.setSize(w, h, false);
    camera.aspect = camFront.aspect = w / h;
    camera.updateProjectionMatrix(); camFront.updateProjectionMatrix();
    placeAll();
  }
  addEventListener('resize', resize);
  resize();
  requestAnimationFrame(frame);

  /* ---------- API ---------- */
  const v = new THREE.Vector3();
  /** Where a file is on screen: centre, size in px, and its label point. */
  function screenOf(id) {
    const f = files.get(id);
    if (!f) return null;
    f.group.updateMatrixWorld();
    v.copy(f.group.position).add(f.lift.position).project(camera);
    const depth = f.group.position.distanceTo(camera.position);
    const px = f.size / pxToWorld(depth);
    return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight, size: px, front: f.layer === FRONT, z: v.z };
  }

  function tween(ms, fn) {
    return new Promise((res) => {
      const t0 = performance.now();
      const step = (now) => {
        const k = Math.min(1, (now - t0) / ms);
        fn(k);
        if (k < 1) requestAnimationFrame(step); else res();
      };
      requestAnimationFrame(step);
    });
  }
  const setLayer = (f, layer) => f.icon.traverse((o) => { if (o.isMesh) o.layers.set(layer); });

  /** The file flies at the camera until it fills the screen. */
  async function zoomIn(id, ms = 480) {
    const f = files.get(id);
    if (!f) return;
    f.zoom = true;
    setLayer(f, FRONT);
    const from = f.group.position.clone(), fromS = f.icon.scale.x;
    const dir = new THREE.Vector3().subVectors(camera.position, from).normalize();
    const to = camera.position.clone().sub(dir.multiplyScalar(1.1));
    if (reducedMotion()) ms = 1;
    await tween(ms, (k) => {
      const e = k * k * k;
      f.group.position.lerpVectors(from, to, e);
      f.icon.scale.setScalar(fromS * (1 + e * 1.8));
      f.group.rotation.y = e * 0.6;
    });
  }
  /** The reverse: from filling the screen back to its spot. */
  async function zoomOut(id, ms = 480) {
    const f = files.get(id);
    if (!f) return;
    f.zoom = true;
    setLayer(f, FRONT);
    const to = f.home.clone(), toS = f.size / (24 * VOX);
    const dir = new THREE.Vector3().subVectors(camera.position, to).normalize();
    const from = camera.position.clone().sub(dir.multiplyScalar(1.1));
    if (reducedMotion()) ms = 1;
    await tween(ms, (k) => {
      const e = 1 - Math.pow(1 - k, 3);
      f.group.position.lerpVectors(from, to, e);
      f.icon.scale.setScalar(toS * (1 + (1 - e) * 1.8));
      f.group.rotation.y = (1 - e) * 0.6;
    });
    f.icon.scale.setScalar(toS);
    setLayer(f, f.layer);
    f.zoom = null;
  }

  return {
    setFiles, screenOf, zoomIn, zoomOut, hill,
    hover(id, on) { const f = files.get(id); if (f) f.hoverT = on; },
    moonWink() { wink = 0; },
    /** Where the moon is on screen (for the sky events). */
    moonOnScreen() { const v = moon.position.clone().project(camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; },
    select(id) { const f = files.get(id); if (f) f.sel = 0.1; },
    onFrame(fn) { listeners.add(fn); },
    ids: () => [...files.keys()],
    stop() { running = false; },
  };
}
