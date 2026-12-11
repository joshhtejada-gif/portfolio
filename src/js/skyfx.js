// Random sky events over the night scene, drawn on a canvas that sits right above the 3D scene and below
// everything else (CDs, files, windows), so they never cover anything you can click.
// One event at a time, every ~20–40 s: a pixel UFO on a wavy path (blinking lights, one beam flicker, and
// sometimes it stops, wobbles and zips off), a shooting star (sometimes two), a satellite creeping across,
// a far-off plane with blinking lights, or fireflies over the grass. Every 2–3 minutes something rare:
// a meteor shower, the moon winks, or a cow floats up into the UFO's beam.
// Under reduced motion there are no flybys (the stars still twinkle in the 3D sky). Paused while a video plays.

import { reducedMotion } from './ui.js';

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export function initSkyFx({ scene }) {
  const cv = document.createElement('canvas');
  cv.className = 'gl gl--fx';
  cv.setAttribute('aria-hidden', 'true');
  document.querySelector('.gl--back').after(cv);
  const x = cv.getContext('2d');
  let W = 0, H = 0, dpr = 1;
  const size = () => {
    dpr = Math.min(devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); x.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  size(); addEventListener('resize', size);

  let ev = null, raf = 0, last = 0, timer = 0, paused = false, lastRare = performance.now();
  // a height in the open sky: beside/above the home computer on desktop, the thin band under the header on phones
  const sky = (a, b) => (W < 700 ? H * rand(0.03, 0.065) : H * rand(a, b));
  const tell = (kind, px) => document.dispatchEvent(new CustomEvent('sky:event', { detail: { kind, x: px } }));

  /* ---------- the events: each returns { step(dt, t) → alive?, draw() } ---------- */
  function ufo({ cow = false } = {}) {
    const ltr = Math.random() < 0.5, y0 = sky(0.1, 0.26), dur = rand(6, 8);
    // it stops / flickers its beam out in the open sky to one side, not behind the computer in the middle
    const side = () => (Math.random() < 0.5 ? rand(0.13, 0.24) : rand(0.76, 0.87));
    const stopAt = cow ? side() : Math.random() < 0.35 ? side() : -1, flickAt = side();
    let k = 0, held = 0, zip = 1, beam = 0, cowY = 0;
    const s = Math.max(0.8, Math.min(1.3, W / 1100));
    const pos = () => {
      const u = ltr ? k : 1 - k;
      return { px: -60 + u * (W + 120), py: y0 + Math.sin(k * 9) * 10 };
    };
    tell('ufo', W / 2);
    return {
      step(dt, t) {
        if (stopAt > 0 && k >= stopAt && held < (cow ? 3.4 : 1.2)) {
          held += dt;
          if (cow) { beam = held > 0.3 ? 1 : 0; cowY = Math.min(1, Math.max(0, (held - 0.5) / 2.4)); }
          if (held >= (cow ? 3.4 : 1.2)) { zip = 3.2; beam = 0; }
        } else {
          k += (dt / dur) * zip;
          beam = !cow && Math.abs(k - flickAt) < 0.02 && Math.sin(t * 60) > 0 ? 0.8 : beam * 0.85;
        }
        return k < 1.05;
      },
      draw(t) {
        const { px, py } = pos();
        const wob = stopAt > 0 && k >= stopAt && held < (cow ? 3.4 : 1.2) ? Math.sin(t * 18) * 0.18 : 0;
        x.save(); x.translate(px, py); x.rotate(wob); x.scale(s, s);
        if (beam > 0.02) {   // the tractor beam
          const g = x.createLinearGradient(0, 6, 0, H * 0.5);
          g.addColorStop(0, `rgba(170,255,210,${0.45 * beam})`); g.addColorStop(1, 'rgba(170,255,210,0)');
          x.fillStyle = g; x.beginPath(); x.moveTo(-8, 6); x.lineTo(8, 6); x.lineTo(46, H * 0.5); x.lineTo(-46, H * 0.5); x.closePath(); x.fill();
        }
        if (cow && cowY > 0) drawCow(0, H * 0.42 * (1 - cowY) + 10, 1 - cowY * 0.6);
        // saucer
        x.fillStyle = '#b9c3d6'; x.beginPath(); x.ellipse(0, 0, 26, 7, 0, 0, Math.PI * 2); x.fill();
        x.fillStyle = '#6c7690'; x.beginPath(); x.ellipse(0, 3, 26, 4, 0, 0, Math.PI); x.fill();
        x.fillStyle = 'rgba(140,230,255,.85)'; x.beginPath(); x.ellipse(0, -4, 10, 8, 0, Math.PI, Math.PI * 2); x.fill();
        x.fillStyle = 'rgba(255,255,255,.5)'; x.fillRect(-5, -9, 3, 3);
        ['#ff4d4d', '#ffd84a', '#5dff7a', '#ffd84a', '#ff4d4d'].forEach((c, i) => {
          const on = Math.floor(t * 6 + i) % 2 === 0;
          x.fillStyle = on ? c : 'rgba(40,40,50,.9)'; x.fillRect(-19 + i * 9.5, 1, 3, 3);
        });
        x.restore();
      },
    };
  }
  function drawCow(cx, cy, sc) {   // a tiny pixel cow
    x.save(); x.translate(cx, cy); x.scale(sc, sc);
    x.fillStyle = '#f4f1ea'; x.fillRect(-9, -5, 18, 9); x.fillRect(7, -8, 6, 6);
    x.fillStyle = '#1b1b1b'; x.fillRect(-5, -5, 5, 4); x.fillRect(2, -1, 4, 4); x.fillRect(11, -7, 2, 2);
    x.fillStyle = '#f4f1ea'; x.fillRect(-8, 4, 2, 4); x.fillRect(-3, 4, 2, 4); x.fillRect(3, 4, 2, 4); x.fillRect(7, 4, 2, 4);
    x.restore();
  }
  function shootingStar(delay = 0) {
    const ltr = Math.random() < 0.5, x0 = rand(0.15, 0.85) * W, y0 = sky(0.04, 0.18);
    const len = rand(160, 260), ang = rand(0.35, 0.6), dir = ltr ? 1 : -1, dur = rand(0.8, 1.2);
    let k = -delay / dur;
    if (!delay) tell('star', x0);
    return {
      step(dt) { k += dt / dur; return k < 1.15; },
      draw() {
        if (k < 0) return;
        const u = Math.min(1, k), hx = x0 + dir * Math.cos(ang) * len * 1.6 * u, hy = y0 + Math.sin(ang) * len * 1.6 * u;
        const tx = hx - dir * Math.cos(ang) * len * Math.min(1, u * 2.2), ty = hy - Math.sin(ang) * len * Math.min(1, u * 2.2);
        const fade = k > 1 ? Math.max(0, 1 - (k - 1) / 0.15) : 1;
        const g = x.createLinearGradient(hx, hy, tx, ty);
        g.addColorStop(0, `rgba(255,255,255,${0.95 * fade})`); g.addColorStop(0.3, `rgba(170,205,255,${0.5 * fade})`); g.addColorStop(1, 'rgba(120,160,255,0)');
        x.strokeStyle = g; x.lineWidth = 2; x.lineCap = 'round'; x.beginPath(); x.moveTo(hx, hy); x.lineTo(tx, ty); x.stroke();
        x.fillStyle = `rgba(255,255,255,${fade})`; x.beginPath(); x.arc(hx, hy, 1.8, 0, 6.28); x.fill();
      },
    };
  }
  function group(list) {   // several events as one (meteor shower, double shooting star)
    return { step: (dt, t) => list.map((e) => e.step(dt, t)).some(Boolean), draw: (t) => list.forEach((e) => e.draw(t)) };
  }
  function satellite() {
    const ltr = Math.random() < 0.5, y0 = sky(0.05, 0.2), y1 = y0 + rand(-0.06, 0.06) * H, dur = rand(15, 20);
    let k = 0;
    return {
      step(dt) { k += dt / dur; return k < 1; },
      draw(t) {
        const u = ltr ? k : 1 - k, px = u * W, py = y0 + (y1 - y0) * k;
        const glint = 0.55 + 0.45 * Math.max(0, Math.sin(t * 0.9)) ** 8;
        x.fillStyle = `rgba(235,240,255,${glint})`; x.fillRect(px - 1, py - 1, 2, 2);
      },
    };
  }
  function plane() {
    const ltr = Math.random() < 0.5, y0 = sky(0.12, 0.3), dur = rand(20, 26);
    let k = 0;
    return {
      step(dt) { k += dt / dur; return k < 1; },
      draw(t) {
        const u = ltr ? k : 1 - k, px = u * W, py = y0 - k * 8;
        x.fillStyle = 'rgba(30,36,60,.8)'; x.fillRect(px - 6, py - 1, 12, 2);
        if (Math.floor(t * 1.4) % 2 === 0) { x.fillStyle = '#ff3b3b'; x.fillRect(px + (ltr ? -7 : 5), py - 1, 2, 2); }
        if ((t * 1000) % 1300 < 90) { x.fillStyle = '#fff'; x.fillRect(px + (ltr ? 5 : -7), py - 1, 2, 2); }
      },
    };
  }
  function fireflies() {
    const n = W < 700 ? 9 : 18, dur = rand(14, 20);
    const flies = Array.from({ length: n }, () => ({ x: rand(0.03, 0.97) * W, y: rand(0.6, 0.97) * H, ph: rand(0, 6.28), sp: rand(0.4, 1), born: rand(0, dur * 0.3) }));
    let age = 0;
    return {
      step(dt) { age += dt; return age < dur; },
      draw(t) {
        for (const f of flies) {
          const life = age - f.born; if (life < 0) continue;
          const a = Math.min(1, life / 1.2) * Math.min(1, (dur - age) / 1.5) * (0.4 + 0.6 * Math.max(0, Math.sin(t * 2.2 * f.sp + f.ph)));
          const px = f.x + Math.sin(t * 0.5 * f.sp + f.ph) * 30, py = f.y + Math.cos(t * 0.4 * f.sp + f.ph * 2) * 14;
          const g = x.createRadialGradient(px, py, 0, px, py, 14);
          g.addColorStop(0, `rgba(250,255,190,${a})`); g.addColorStop(0.25, `rgba(225,255,120,${a * 0.75})`); g.addColorStop(1, 'rgba(210,255,110,0)');
          x.fillStyle = g; x.beginPath(); x.arc(px, py, 14, 0, 6.28); x.fill();
        }
      },
    };
  }

  /* ---------- the scheduler: one event at a time ---------- */
  function next() {
    clearTimeout(timer);
    timer = setTimeout(fire, rand(20000, 40000));
  }
  function fire() {
    if (ev || paused || document.hidden || reducedMotion()) { next(); return; }
    const now = performance.now();
    if (now - lastRare > rand(120000, 180000)) {
      lastRare = now;
      const r = pick(['shower', 'wink', 'cow']);
      if (r === 'wink') { scene?.moonWink?.(); next(); return; }
      ev = r === 'shower' ? group(Array.from({ length: 4 + Math.floor(Math.random() * 3) }, (_, i) => shootingStar(i * rand(0.15, 0.4)))) : ufo({ cow: true });
    } else {
      const r = pick(['ufo', 'ufo', 'star', 'star', 'satellite', 'plane', 'fireflies']);
      ev = r === 'ufo' ? ufo() : r === 'star' ? (Math.random() < 0.3 ? group([shootingStar(), shootingStar(0.5)]) : shootingStar())
        : r === 'satellite' ? satellite() : r === 'plane' ? plane() : fireflies();
    }
    start();
  }
  function start() { if (!raf) { last = 0; raf = requestAnimationFrame(frame); } }
  function frame(now) {
    raf = 0;
    const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
    x.clearRect(0, 0, W, H);
    if (!ev || paused) { ev = paused ? ev : null; if (!ev) next(); return; }
    const t = now / 1000;
    const alive = ev.step(dt, t);
    ev.draw(t);
    if (!alive) { ev = null; x.clearRect(0, 0, W, H); next(); return; }
    raf = requestAnimationFrame(frame);
  }
  document.addEventListener('media:state', (e) => {
    paused = !!e.detail?.open;
    if (paused) { x.clearRect(0, 0, W, H); } else if (ev) start();
  });
  // the first one comes a little sooner, so it gets noticed
  timer = setTimeout(fire, rand(9000, 14000));
  return { fire: (kind) => { ev = kind === 'cow' ? ufo({ cow: true }) : kind === 'shower' ? group([0, .2, .45, .7, .9].map((d) => shootingStar(d))) : kind === 'ufo' ? ufo() : kind === 'star' ? shootingStar() : kind === 'satellite' ? satellite() : kind === 'plane' ? plane() : fireflies(); start(); } };
}
