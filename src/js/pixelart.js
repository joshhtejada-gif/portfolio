// Pixel art, drawn in code at native low resolution (no image files, all original).
// Shown scaled up with image-rendering: pixelated so it stays crunchy.
// Desktop icons are 24×24 (some with animation frames), cursors come from tiny bitmaps.

const P = {
  k: '#000000', w: '#ffffff', l: '#dfdfdf', g: '#c0c0c0', m: '#a0a0a0', d: '#808080', D: '#404040',
  y: '#ffd84a', Y: '#e8b02a', o: '#b97a14', p: '#fff3b0',
  b: '#1f5fd6', B: '#6fb2ff', n: '#0a246a', c: '#00b3ff',
  e: '#39ff5a', E: '#138a2c', r: '#e8321f', s: '#d9dde3', S: '#aab3c0', t: '#8aa0b8',
};

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function painter(c) {
  const x = c.getContext('2d');
  const col = (v) => P[v] || v;
  const api = {
    rect(px, py, w, h, v) { x.fillStyle = col(v); x.fillRect(px, py, w, h); return api; },
    dot(px, py, v) { x.fillStyle = col(v); x.fillRect(px, py, 1, 1); return api; },
    disc(cx, cy, r, v) {
      x.fillStyle = col(v);
      for (let yy = -r; yy <= r; yy++) for (let xx = -r; xx <= r; xx++) if (xx * xx + yy * yy <= r * r + r * 0.6) x.fillRect(cx + xx, cy + yy, 1, 1);
      return api;
    },
    clear(px, py, w, h) { x.clearRect(px, py, w, h); return api; },
    text(px, py, str, v) { // 3×5 pixel font
      let cx = px;
      for (const ch of str) {
        const g = FONT[ch];
        if (g) g.forEach((row, j) => [...row].forEach((bit, i) => { if (bit === '1') api.dot(cx + i, py + j, v); }));
        cx += 4;
      }
      return api;
    },
    ctx: x,
  };
  return api;
}

const FONT = {
  M: ['101', '111', '111', '101', '101'], O: ['111', '101', '101', '101', '111'], V: ['101', '101', '101', '101', '010'],
  J: ['001', '001', '001', '101', '111'], P: ['111', '101', '111', '100', '100'], G: ['111', '100', '101', '101', '111'],
};

/** 1px black outline around every opaque pixel (4-neighbour), like classic icons. */
function outline(c) {
  const x = c.getContext('2d');
  const { width: w, height: h } = c;
  const d = x.getImageData(0, 0, w, h), a = (i, j) => (i < 0 || j < 0 || i >= w || j >= h ? 0 : d.data[(j * w + i) * 4 + 3]);
  const out = [];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    if (a(i, j)) continue;
    if (a(i - 1, j) || a(i + 1, j) || a(i, j - 1) || a(i, j + 1)) out.push([i, j]);
  }
  x.fillStyle = '#000';
  for (const [i, j] of out) x.fillRect(i, j, 1, 1);
  return c;
}

/* ---------- desktop icons (24×24) ---------- */

function folder() {
  const c = canvas(24, 24), p = painter(c);
  p.rect(2, 5, 8, 3, 'Y').rect(2, 7, 20, 13, 'Y');
  p.rect(4, 8, 16, 6, 'w').rect(5, 9, 14, 1, 'l').rect(5, 11, 12, 1, 'l');
  p.rect(2, 11, 20, 9, 'y').rect(2, 11, 20, 1, 'p').rect(2, 19, 20, 1, 'o').rect(21, 11, 1, 9, 'o');
  return [outline(c)];
}

function globeFrames(n = 12) {
  const frames = [];
  const land = (lon, lat) =>
    Math.sin(lon * 2 + 1) * Math.cos(lat * 2.6) + 0.7 * Math.sin(lon * 3.7 - lat * 2.1) + 0.45 * Math.cos(lon * 5.3 + lat * 4) - 0.2;
  const OCEAN = ['#0b3c9e', '#1f5fd6', '#3c8cf0', '#8cc8ff'], LAND = ['#155e1c', '#2fae2a', '#5fd04a', '#b4f07e'];
  for (let f = 0; f < n; f++) {
    const c = canvas(24, 24), x = c.getContext('2d'), rot = (f / n) * Math.PI * 2, R = 10.5;
    for (let j = 0; j < 24; j++) for (let i = 0; i < 24; i++) {
      const nx = (i + 0.5 - 12) / R, ny = (j + 0.5 - 12) / R, rr = nx * nx + ny * ny;
      if (rr > 1) continue;
      const nz = Math.sqrt(1 - rr);
      const lon = Math.atan2(nx, nz) + rot, lat = Math.asin(-ny);
      const light = Math.max(0, Math.min(0.999, 0.45 + 0.55 * (-0.45 * nx - 0.55 * ny + 0.7 * nz)));
      const k = Math.floor(light * 4);
      x.fillStyle = Math.abs(lat) > 1.22 ? (k > 1 ? '#ffffff' : '#cfe2f5') : land(lon, lat) > 0.35 ? LAND[k] : OCEAN[k];
      x.fillRect(i, j, 1, 1);
    }
    frames.push(outline(c));
  }
  return frames;
}

function trashFrames() {
  const body = (p) => {
    for (let y = 10; y <= 21; y++) {
      const inset = Math.floor((y - 10) / 5);
      p.rect(6 + inset, y, 12 - inset * 2, 1, 'g');
    }
    for (let x = 8; x <= 16; x += 3) p.rect(x, 11, 1, 9, 'd');
    p.rect(7, 10, 1, 10, 'l').rect(6, 21, 12, 1, 'd');
  };
  const closed = canvas(24, 24), pc = painter(closed);
  body(pc);
  pc.rect(5, 7, 14, 3, 'l').rect(5, 9, 14, 1, 'd').rect(10, 5, 4, 2, 'd').rect(11, 5, 2, 1, 'g');
  const open = canvas(24, 24), po = painter(open);
  body(po);
  po.rect(6, 10, 12, 1, 'D').rect(9, 8, 4, 2, 'w').rect(12, 7, 3, 3, 'l'); // the inside + crumpled paper
  for (let i = 0; i < 14; i++) po.rect(3 + i, 4 + Math.floor((13 - i) / 5), 1, 3, i % 4 ? 'l' : 'g');
  po.rect(7, 2, 4, 2, 'd');
  return [outline(closed), outline(open)];
}

function monitorFrames(n = 8) {
  const frames = [], beat = [0, 0, 0, 0, 0, -1, 1, -4, 3, 0, -1, 0, 0, 0];
  for (let f = 0; f < n; f++) {
    const c = canvas(24, 24), p = painter(c);
    p.rect(3, 2, 18, 15, 'l').rect(3, 2, 18, 1, 'w').rect(20, 2, 1, 15, 'm').rect(5, 4, 14, 11, 'k');
    p.rect(9, 17, 6, 2, 'g').rect(4, 19, 16, 3, 'l').rect(4, 21, 16, 1, 'm').rect(13, 20, 5, 1, 'd').dot(6, 20, 'e');
    const head = Math.floor((f / n) * 14);
    for (let i = 0; i < 14; i++) {
      const age = (head - i + 14) % 14;
      if (age > 7) continue;
      p.dot(5 + i, 9 + beat[i], age === 0 ? 'w' : age < 3 ? 'e' : 'E');
    }
    frames.push(outline(c));
  }
  return frames;
}

function cassette() {
  const c = canvas(24, 24), p = painter(c);
  p.rect(1, 6, 22, 13, 'D').rect(1, 6, 22, 1, 'd');
  p.rect(3, 8, 18, 6, 'w').rect(3, 8, 18, 2, 'r').rect(3, 11, 18, 1, 'b');
  p.rect(7, 14, 10, 3, 'k').disc(8, 15, 1, 'w').disc(15, 15, 1, 'w').dot(8, 15, 'D').dot(15, 15, 'D');
  p.rect(5, 18, 14, 1, 'd').dot(2, 7, 'm').dot(21, 7, 'm').dot(2, 17, 'm').dot(21, 17, 'm');
  return [outline(c)];
}

function page(p, x0, w) {
  p.rect(x0, 2, w, 20, 'w').clear(x0 + w - 4, 2, 4, 4);
  for (let i = 0; i < 4; i++) p.rect(x0 + w - 4, 2 + i, i + 1, 1, 'l');
  p.rect(x0 + w - 4, 5, 4, 1, 'm');
}

function movieFile() {
  const c = canvas(24, 24), p = painter(c);
  page(p, 4, 16);
  p.rect(4, 2, 3, 20, 'k').rect(17, 6, 3, 16, 'k');
  for (let y = 3; y < 21; y += 3) { p.dot(5, y, 'w'); if (y > 6) p.dot(18, y, 'w'); }
  for (let i = 0; i < 6; i++) p.rect(10, 7 + i, Math.min(i, 5 - i) * 2 + 1, 1, 'c'); // play triangle
  p.rect(4, 16, 16, 6, 'n').text(6, 17, 'MOV', 'w');
  return [outline(c)];
}

function jpegFile() {
  const c = canvas(24, 24), p = painter(c);
  page(p, 4, 16);
  p.rect(3, 3, 13, 7, 'b').text(4, 4, 'JPG', 'w');
  p.rect(6, 12, 12, 8, 'B').disc(14, 14, 1, 'y');
  for (let i = 0; i < 12; i++) { const h = 2 + Math.round(1.5 + Math.sin(i * 0.7) * 1.5); p.rect(6 + i, 20 - h, 1, h, i % 3 ? '#2fae2a' : '#5fd04a'); }
  return [outline(c)];
}

function flipPhone() {
  const c = canvas(24, 24), p = painter(c);
  p.rect(15, 0, 2, 3, 'd');
  p.rect(8, 2, 9, 9, 'S').rect(9, 3, 7, 6, 'b').rect(10, 4, 5, 1, 'B').rect(10, 6, 4, 1, 'B');
  p.rect(8, 11, 9, 2, 'd');
  p.rect(8, 13, 9, 10, 's').disc(12, 14, 1, 'b');
  for (let r = 0; r < 4; r++) for (let k = 0; k < 3; k++) p.dot(10 + k * 2, 16 + r * 2, 'D');
  return [outline(c)];
}

function digicam() {
  const c = canvas(24, 24), p = painter(c);
  p.rect(4, 5, 6, 2, 'S').rect(17, 5, 3, 2, 'r');
  p.rect(1, 7, 22, 12, 's').rect(1, 7, 22, 1, 'w').rect(1, 18, 22, 1, 't');
  p.disc(9, 13, 5, 'D').disc(9, 13, 3, 'k').disc(9, 13, 1, 'b').dot(8, 12, 'w');
  p.rect(16, 9, 5, 3, 'w').rect(17, 14, 4, 1, 't').rect(17, 16, 4, 1, 't');
  return [outline(c)];
}

function cd() {
  const c = canvas(24, 24), x = c.getContext('2d');
  const SHEEN = ['#e6ecf3', '#cfe9ff', '#f6d8ff', '#fff3c4', '#d6f7e6', '#c9d6e6'];
  for (let j = 0; j < 24; j++) for (let i = 0; i < 24; i++) {
    const dx = i + 0.5 - 12, dy = j + 0.5 - 12, r = Math.hypot(dx, dy);
    if (r > 10.6 || r < 2.2) continue;
    const a = Math.atan2(dy, dx);
    x.fillStyle = r < 4.2 ? '#f4f6f9' : SHEEN[Math.floor(((a / Math.PI + 1) * 3 + r / 6)) % SHEEN.length];
    x.fillRect(i, j, 1, 1);
  }
  return [outline(c)];
}

function notepad() {
  const c = canvas(24, 24), p = painter(c);
  p.rect(5, 3, 14, 19, 'w').rect(5, 3, 14, 4, 'b').rect(5, 3, 14, 1, 'B');
  for (let y = 9; y < 20; y += 2) p.rect(7, y, y % 4 ? 10 : 7, 1, 'm');
  for (let x = 7; x < 18; x += 3) p.rect(x, 1, 1, 4, 'd');
  return [outline(c)];
}

function bulb() {
  const c = canvas(24, 24), p = painter(c);
  p.disc(12, 9, 6, 'y').rect(9, 14, 6, 3, 'y').rect(9, 17, 6, 1, 'd').rect(9, 18, 6, 1, 'g').rect(10, 19, 4, 1, 'd').rect(11, 20, 2, 1, 'D');
  p.rect(9, 6, 2, 3, 'p').dot(11, 5, 'p');
  return [outline(c)];
}

function speaker(on) {
  const c = canvas(16, 16), p = painter(c);
  p.rect(2, 6, 3, 4, 'g').rect(5, 4, 1, 8, 'g').rect(6, 3, 1, 10, 'g').rect(7, 2, 1, 12, 'g');
  if (on) { p.rect(10, 6, 1, 4, 'k').rect(12, 4, 1, 8, 'k'); }
  else { for (let i = 0; i < 5; i++) { p.dot(9 + i, 5 + i, 'r'); p.dot(13 - i, 5 + i, 'r'); } }
  return [outline(c)];
}

/* ---------- 3D desktop files: icons drawn in parts, so the scene can extrude and animate them ---------- */
// Each part is a 24×24 canvas in the same frame; depth is how many voxels thick it is,
// z pushes it forward (+) or back. Parts with an `anim` name get an idle animation in 3D.

function part(draw) { const c = canvas(24, 24); draw(painter(c)); return outline(c); }

function zipFolder(base, dark, light, extra) {
  return part((p) => {
    p.rect(2, 5, 8, 3, dark).rect(2, 7, 20, 13, dark);
    p.rect(4, 8, 16, 5, 'w').rect(5, 9, 13, 1, 'l');
    p.rect(2, 11, 20, 9, base).rect(2, 11, 20, 1, light).rect(2, 19, 20, 1, dark);
    for (let y = 11; y < 19; y++) p.dot(y % 2 ? 11 : 12, y, 'D');   // zipper teeth
    p.rect(10, 14, 4, 3, 'l').dot(11, 15, 'm').dot(12, 15, 'm');     // zip pull
    extra?.(p);
  });
}

const PARTS = {
  zip: () => [{ canvas: zipFolder('y', 'Y', 'p'), depth: 4 }],
  vaultzip: () => [
    { canvas: zipFolder('#8c9cff', '#5b6ad6', '#c4ccff'), depth: 4 },
    { canvas: part((p) => { p.rect(15, 15, 7, 6, 'y').rect(15, 15, 7, 1, 'p').rect(16, 12, 1, 3, 'm').rect(20, 12, 1, 3, 'm').rect(17, 11, 3, 1, 'm').dot(18, 17, 'D').dot(18, 18, 'D'); }), depth: 2, z: 2.5 },
  ],
  notepad: () => [{ canvas: notepad()[0], depth: 3 }],
  exe: () => [{ canvas: part((p) => {
    p.rect(2, 4, 20, 17, 'g').rect(2, 4, 20, 1, 'w').rect(3, 5, 18, 3, 'b').rect(18, 5, 2, 2, 'g');
    p.rect(4, 9, 16, 10, 'w');
    p.rect(6, 11, 12, 7, 'y').rect(6, 11, 12, 1, 'Y');
    for (let i = 0; i < 6; i++) { p.dot(6 + i, 12 + Math.floor(i / 1.6), 'o'); p.dot(17 - i, 12 + Math.floor(i / 1.6), 'o'); }
  }), depth: 3 }],
  cddrive: () => [
    { canvas: part((p) => { p.rect(1, 13, 22, 9, 'l').rect(1, 13, 22, 1, 'w').rect(1, 21, 22, 1, 'm').rect(3, 16, 12, 2, 'd').dot(18, 17, 'e').rect(20, 16, 2, 2, 'g'); }), depth: 7 },
    { canvas: part((p) => {
      p.rect(3, 11, 15, 2, 'g');                                         // the tray
      const SHEEN = ['#e6ecf3', '#cfe9ff', '#f6d8ff', '#fff3c4', '#d6f7e6'];
      for (let j = 0; j < 11; j++) for (let i = 0; i < 15; i++) {          // the disc, seen at an angle
        const dx = i - 7, dy = (j - 5.5) * 1.4, r = Math.hypot(dx, dy);
        if (r <= 7.2 && r > 1.4) p.dot(3 + i, j, r < 2.6 ? 'w' : SHEEN[(i + j) % SHEEN.length]);
      }
    }), depth: 1, z: 1.5, anim: 'tray' },
  ],
  camera: () => [
    { canvas: part((p) => {
      p.rect(2, 7, 20, 13, 's').rect(2, 7, 20, 1, 'w').rect(2, 19, 20, 1, 't').rect(15, 4, 5, 3, 'S');
      p.disc(9, 13, 5, 'D').disc(9, 13, 4, 'k').disc(9, 13, 3, 'b').disc(9, 13, 1, 'B').dot(8, 12, 'w');
      p.rect(16, 15, 4, 1, 't').rect(16, 17, 4, 1, 't');
    }), depth: 6 },
    { canvas: part((p) => { p.rect(16, 9, 4, 3, 'w'); }), depth: 1, z: 3, anim: 'flash' },
  ],
  bin: () => [
    { canvas: part((p) => {
      for (let y = 8; y <= 22; y++) { const k = Math.floor((y - 8) / 6); p.rect(4 + k, y, 16 - k * 2, 1, 'w'); }
      for (let y = 9; y <= 21; y += 3) p.rect(5, y, 14, 1, 'l');
      const G = '#3fbf5a';                                                 // a recycle mark
      p.rect(9, 12, 6, 1, G).rect(8, 13, 1, 3, G).rect(15, 13, 1, 3, G).rect(9, 17, 6, 1, G).dot(14, 11, G).dot(9, 18, G).dot(16, 15, G).dot(7, 14, G);
    }), depth: 6 },
    { canvas: part((p) => { p.rect(3, 5, 18, 3, 'l').rect(3, 5, 18, 1, 'w').rect(9, 3, 6, 2, 'g'); }), depth: 6.5, anim: 'lid' },
  ],
  crt: () => [
    { canvas: part((p) => {
      p.rect(3, 2, 18, 15, '#e9e4d6').rect(3, 2, 18, 1, 'w').rect(20, 2, 1, 15, '#bdb6a3');
      p.rect(8, 17, 8, 2, '#d6d0bf').rect(2, 19, 20, 4, '#e9e4d6').rect(2, 22, 20, 1, '#bdb6a3').rect(13, 20, 6, 1, 'd').dot(5, 21, 'e');
      p.rect(5, 4, 14, 11, 'k');
    }), depth: 7 },
    { canvas: part((p) => { p.rect(6, 5, 12, 9, '#2a5fd6'); for (let y = 6; y < 14; y += 2) p.rect(6, y, 12, 1, '#3d74ec'); p.rect(8, 7, 5, 1, 'w').rect(8, 9, 7, 1, '#bfe0ff'); }), depth: 1, z: 3.2, anim: 'screen' },
  ],
  musiccd: () => [
    { canvas: part((p) => { p.rect(3, 3, 2, 12, 'k').rect(3, 3, 7, 2, 'k').rect(8, 3, 2, 10, 'k').disc(3, 15, 2, 'k').disc(8, 13, 2, 'k'); }), depth: 3, z: 1.5 },
    { canvas: cd()[0], depth: 1, z: -1, anim: 'spin' },
  ],
  mail: () => [{ canvas: part((p) => {
    p.rect(2, 6, 20, 13, 'w').rect(2, 6, 20, 1, 'l');
    for (let i = 0; i < 10; i++) { p.dot(2 + i, 7 + Math.floor(i * 0.7), 'b'); p.dot(21 - i, 7 + Math.floor(i * 0.7), 'b'); }
    p.rect(2, 18, 20, 1, 'B');
  }), depth: 3 }],
  padlock: () => [
    { canvas: part((p) => { p.rect(5, 11, 14, 11, 'y').rect(5, 11, 14, 1, 'p').rect(5, 21, 14, 1, 'Y').rect(11, 14, 2, 4, 'D').dot(11, 15, 'k'); }), depth: 5 },
    { canvas: part((p) => { p.rect(7, 4, 2, 7, 'm').rect(15, 4, 2, 7, 'm').rect(8, 3, 8, 2, 'm'); }), depth: 2, anim: 'shackle' },
  ],
};

/** The parts of a 3D desktop file: [{ canvas, depth, z, anim }]. */
export function iconParts(name) { return (PARTS[name] || PARTS.zip)(); }

const MAKERS = {
  folder, globe: globeFrames, trash: trashFrames, monitor: monitorFrames, cassette, movie: movieFile,
  jpeg: jpegFile, phone: flipPhone, digicam, cd, notepad, bulb,
  'speaker-on': () => speaker(true), 'speaker-off': () => speaker(false),
};
const cache = new Map();

/** Animation frames (canvases) for a named icon. */
export function frames(name) {
  if (!cache.has(name)) cache.set(name, MAKERS[name]());
  return cache.get(name);
}

/** A data URL for one frame of an icon (for <img> and CSS backgrounds). */
const urls = new Map();
export function iconURL(name, frame = 0) {
  const k = `${name}:${frame}`;
  if (!urls.has(k)) urls.set(k, frames(name)[frame].toDataURL('image/png'));
  return urls.get(k);
}

/** Paint frame `i` of an icon into a canvas of the same size. */
export function paint(target, name, i = 0) {
  const fs = frames(name), f = fs[i % fs.length];
  const x = target.getContext('2d');
  x.clearRect(0, 0, target.width, target.height);
  x.drawImage(f, 0, 0);
}

/* ---------- cursors ---------- */
// '.' clear, 'K' black, 'W' white, 'Y' sand
const ARROW = [
  'K...........', 'KK..........', 'KWK.........', 'KWWK........', 'KWWWK.......', 'KWWWWK......', 'KWWWWWK.....',
  'KWWWWWWK....', 'KWWWWWWWK...', 'KWWWWWWWWK..', 'KWWWWWKKKKK.', 'KWWKWWK.....', 'KWK.KWWK....', 'KK..KWWK....',
  'K....KWWK...', '.....KWWK...', '......KWWK..', '......KWWK..', '.......KK...',
];
const HAND = [
  '.....KK.........', '....KWWK........', '....KWWK........', '....KWWK........', '....KWWK........', '....KWWKKK......',
  '....KWWKWWKKK...', '....KWWKWWKWWKK.', '.KK.KWWKWWKWWKWK', 'KWWKKWWWWWWWWKWK', 'KWWWKWWWWWWWWWWK', '.KWWKWWWWWWWWWWK',
  '..KWWWWWWWWWWWWK', '..KWWWWWWWWWWWK.', '...KWWWWWWWWWWK.', '...KWWWWWWWWWK..', '....KWWWWWWWWK..', '....KWWWWWWWWK..', '....KKKKKKKKKK..',
];
const WAIT = [
  'KKKKKKKKKKKK', 'KWWWWWWWWWWK', '.KKKKKKKKKK.', '.KWWWWWWWWK.', '.KWYYYYYYWK.', '..KWYYYYWK..', '...KWYYWK...', '....KWWK....',
  '....KWWK....', '...KWWYWK...', '..KWWYYWWK..', '.KWWYYYYWWK.', '.KWYYYYYYWK.', '.KKKKKKKKKK.', 'KWWWWWWWWWWK', 'KKKKKKKKKKKK',
];
const CUR = { K: '#000', W: '#fff', Y: '#e8b02a' };

function bitmap(rows, scale) {
  const c = canvas(rows[0].length * scale, rows.length * scale), x = c.getContext('2d');
  rows.forEach((row, j) => [...row].forEach((ch, i) => { if (CUR[ch]) { x.fillStyle = CUR[ch]; x.fillRect(i * scale, j * scale, scale, scale); } }));
  return c.toDataURL('image/png');
}

/** CSS cursor values: the pixel arrow, the pointing hand and the hourglass (2× and 4× images). */
export function cursors() {
  const set = (rows, hx, hy, fallback) =>
    `url(${bitmap(rows, 2)}) ${hx} ${hy}, ${fallback}`;
  const hi = (rows, hx, hy, fallback) =>
    `-webkit-image-set(url(${bitmap(rows, 2)}) 1x, url(${bitmap(rows, 4)}) 2x) ${hx} ${hy}, ${fallback}`;
  return {
    arrow: set(ARROW, 0, 0, 'default'), arrowHi: hi(ARROW, 0, 0, 'default'),
    hand: set(HAND, 10, 0, 'pointer'), handHi: hi(HAND, 10, 0, 'pointer'),
    wait: set(WAIT, 12, 16, 'wait'), waitHi: hi(WAIT, 12, 16, 'wait'),
    arrowImg: bitmap(ARROW, 2),
  };
}
