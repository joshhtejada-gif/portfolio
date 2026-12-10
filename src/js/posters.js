// Freeze frames for every video.
//   1. video.poster, if set (e.g. media/posters/<id>.webp from scripts/media.sh)
//   2. otherwise, if video.src is a plain file, grab a frame in the browser at posterTime
//      (default 1.5 s), draw it to a canvas and cache it (Cache Storage, so reloads are instant)
//   3. otherwise (sample entries, streams, or a grab that failed): generated sample art,
//      a stand-in "frame" painted on a canvas.

const memo = new Map();

export function posterFor(video, { width = 960 } = {}) {
  const key = `${video.id}|${video.poster}|${video.src}|${video.posterTime}|${video.orientation}|${width}`;
  if (!memo.has(key)) memo.set(key, resolve(video, width));
  return memo.get(key);
}

async function resolve(v, width) {
  if (v.poster) return v.poster;
  if (v.src && !/\.m3u8(\?|$)/i.test(v.src)) {
    try {
      return await cachedGrab(v.src, v.posterTime, Math.max(width, 1280));
    } catch (e) {
      console.warn(`[posters] couldn't grab a frame from ${v.src}: ${e.message}. Using sample art.`);
    }
  }
  return sampleArt(v, width);
}

/* ---------- in-browser frame grab ---------- */

const CACHE = 'posters-v1';

async function cachedGrab(src, t, maxW) {
  const abs = new URL(src, location.href).href;
  const key = new URL(`/__poster-cache/${encodeURIComponent(abs)}?t=${t}&w=${maxW}`, location.origin).href;
  const store = 'caches' in self ? await caches.open(CACHE).catch(() => null) : null;
  const hit = store && (await store.match(key).catch(() => null));
  if (hit) return URL.createObjectURL(await hit.blob());
  const blob = await grabFrame(abs, t, maxW);
  store?.put(key, new Response(blob, { headers: { 'Content-Type': blob.type } })).catch(() => {});
  return URL.createObjectURL(blob);
}

export function grabFrame(src, t = 1.5, maxW = 1280) {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.crossOrigin = 'anonymous';
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    let nudge = 0;
    const end = () => { clearTimeout(timer); clearTimeout(nudge); v.removeAttribute('src'); v.load(); };
    const fail = (msg) => { end(); reject(new Error(msg)); };
    const timer = setTimeout(() => fail('timed out'), 15000);
    v.addEventListener('error', () => fail('the file could not be loaded'), { once: true });
    v.addEventListener('loadedmetadata', () => {
      const d = v.duration;
      v.currentTime = Number.isFinite(d) && d > 0 ? Math.min(t, d * 0.5) : t;
      // Some mobile browsers won't decode a frame until playback starts.
      nudge = setTimeout(() => v.play().then(() => v.pause()).catch(() => {}), 2500);
    }, { once: true });
    v.addEventListener('seeked', () => {
      const k = Math.min(1, maxW / v.videoWidth);
      const c = document.createElement('canvas');
      c.width = Math.round(v.videoWidth * k);
      c.height = Math.round(v.videoHeight * k);
      try {
        c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
        c.toBlob((b) => { end(); b ? resolve(b) : reject(new Error('could not encode the frame')); }, 'image/jpeg', 0.85);
      } catch {
        fail('the video host does not allow frame grabs (CORS)');
      }
    }, { once: true });
    v.src = src;
  });
}

/* ---------- generated sample art ---------- */

export const PALETTES = [
  ['#0a0f2e', '#3b2a6e', '#ffb347', '#06071a'],
  ['#2b3b57', '#e0874a', '#ffd27a', '#2a1609'],
  ['#6fb7d1', '#f4dcbc', '#fff6df', '#1f5c6e'],
  ['#160818', '#6e1c55', '#ff5fa8', '#0b0410'],
  ['#f2a37a', '#f8e3c8', '#fffaf0', '#5a4636'],
  ['#8aa0b4', '#d9dde0', '#ffffff', '#3c4148'],
  ['#05121f', '#0f4a5c', '#5ef2d6', '#02070d'],
  ['#1c0d06', '#7a2e12', '#ffcf6b', '#0d0603'],
  ['#a9c6c9', '#e9d9c0', '#fff2d9', '#4d6b68'],
  ['#20263a', '#58607a', '#f1eee2', '#10131d'],
];

const rnd = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

let noiseTile = null;
function noise() {
  if (noiseTile) return noiseTile;
  noiseTile = document.createElement('canvas');
  noiseTile.width = noiseTile.height = 128;
  const x = noiseTile.getContext('2d');
  const d = x.createImageData(128, 128);
  for (let i = 0; i < d.data.length; i += 4) {
    const g = (Math.random() * 255) | 0;
    d.data[i] = d.data[i + 1] = d.data[i + 2] = g;
    d.data[i + 3] = 255;
  }
  x.putImageData(d, 0, 0);
  return noiseTile;
}

/** Paints a moody stand-in "frame" (sky, sun, horizon, light streaks, grain, vignette). */
export function paintSample(x, w, h, t, pal, seed, speed = 1) {
  const [a, b, s, g] = pal;
  const hz = h * 0.6;
  let gr = x.createLinearGradient(0, 0, 0, hz);
  gr.addColorStop(0, a); gr.addColorStop(1, b);
  x.fillStyle = gr; x.fillRect(0, 0, w, hz + 2);
  const sx = w * (0.5 + 0.3 * Math.sin(t * 0.05 * speed + seed));
  const sy = hz - h * 0.1 + h * 0.04 * Math.sin(t * 0.09 + seed);
  const r = Math.min(w, h) * 0.14;
  gr = x.createRadialGradient(sx, sy, r * 0.6, sx, sy, r * 4);
  gr.addColorStop(0, s + '99'); gr.addColorStop(1, s + '00');
  x.fillStyle = gr; x.fillRect(0, 0, w, hz + 2);
  x.fillStyle = s; x.beginPath(); x.arc(sx, sy, r, 0, 7); x.fill();
  x.fillStyle = g; x.beginPath(); x.moveTo(0, h);
  for (let i = 0; i <= 24; i++) x.lineTo((i / 24) * w, hz - h * 0.05 * (1 + Math.sin(i * 0.9 + seed * 3)) * rnd(i + seed));
  x.lineTo(w, h); x.fill();
  gr = x.createLinearGradient(0, hz, 0, h);
  gr.addColorStop(0, s + '55'); gr.addColorStop(1, s + '00');
  x.fillStyle = gr; x.fillRect(sx - r * 0.8, hz, r * 1.6, h - hz);
  x.lineCap = 'round';
  const u = Math.max(w, h) / 960;
  for (let i = 0; i < 22; i++) {
    const q = rnd(i * 3.1 + seed), y = hz + (h - hz) * (0.05 + 0.95 * q * q), L = 12 + 160 * q * q, span = w + L * 2;
    const X = ((rnd(i * 7.7 + seed) * span + t * (30 + 260 * q) * speed) % span) - L;
    x.strokeStyle = s + (q > 0.5 ? 'cc' : '88'); x.lineWidth = (1 + 3.5 * q) * u;
    x.beginPath(); x.moveTo(X, y); x.lineTo(X + L * u, y); x.stroke();
  }
  x.save(); x.globalAlpha = 0.09; x.fillStyle = x.createPattern(noise(), 'repeat');
  x.translate(-rnd(t * 13) * 128, -rnd(t * 7) * 128); x.fillRect(0, 0, w + 128, h + 128); x.restore();
  gr = x.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75);
  gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.5)');
  x.fillStyle = gr; x.fillRect(0, 0, w, h);
}

export const paletteFor = (v) => PALETTES[v.index % PALETTES.length];
export const seedFor = (v) => 1 + v.index * 1.618;

const RATIO = { '4:3': 3 / 4, '16:9': 9 / 16, '9:16': 16 / 9, '3:2': 2 / 3 };

/** A stand-in freeze frame: a painted "shot" labelled like "VIDEO 01", in the video's aspect (4:3 by default). */
function sampleArt(v, width) {
  const w = width, h = Math.round(width * (RATIO[v.aspect] || 3 / 4));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d'), seed = seedFor(v);
  paintSample(x, w, h, 3 + seed, paletteFor(v), seed);
  labelSample(x, w, h, v.title);
  return new Promise((res) => c.toBlob((b) => res(URL.createObjectURL(b)), 'image/jpeg', 0.86));
}

export function labelSample(x, w, h, title) {
  const s = Math.min(w, h);
  x.save();
  x.fillStyle = 'rgba(255,255,255,.92)';
  x.font = `700 ${Math.round(s * 0.11)}px Inter, "Helvetica Neue", Arial, sans-serif`;
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.shadowColor = 'rgba(0,0,0,.45)'; x.shadowBlur = s * 0.03;
  x.fillText(String(title || '').toUpperCase(), w / 2, h * 0.42);
  x.font = `500 ${Math.round(s * 0.04)}px Inter, "Helvetica Neue", Arial, sans-serif`;
  x.fillStyle = 'rgba(255,255,255,.75)';
  x.fillText('PLACEHOLDER · 4:3', w / 2, h * 0.55);
  x.restore();
}
