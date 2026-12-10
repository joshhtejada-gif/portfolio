// The lookbook: every video and every still floats in 3D over the sky/hill scene, with depth of field.
// A sharp middle layer (the focus plane), big blurred frames drifting past the camera edges, and small soft
// ones far away. Frames tilt (±15°) and drift slowly; scrolling, dragging, arrow keys or the mouse push the
// camera through the space, and the space loops so it never runs out. A dashed caption box follows
// whichever frame is in focus. A couple of little CRTs play muted preview loops, and a few CDs float by.
// Click (or Enter on) anything to open it in the media player.

import { esc, reducedMotion, rng } from './ui.js';
import { posterFor } from './posters.js';

const DEPTH = 11;          // how deep the space is (it loops)
const FOCUS = 3.3;         // distance of the sharp plane (frames there are drawn at their own size)

export function initLookbook(box, { videos, frames, player }) {
  const r = rng(2026);
  const byId = new Map(videos.map((v) => [v.id, v]));
  const items = [];
  const add = (kind, data) => items.push({ kind, ...data, x: 0, y: 0, z: 0, tilt: (r() - 0.5) * 30, sway: r() * 6.28, el: null, blur: -1 });
  videos.forEach((v) => add('video', { v, label: `${v.title} · ${v.runtime} · ${v.year}`, ratio: ratio(v.aspect) }));
  frames.filter((f) => f.image).forEach((f) => add('still', { f, v: byId.get(f.video), label: f.caption ? `${f.caption.replace(/^still · /, 'still · ')} · 2026` : 'still · 2026', ratio: ratio(f.aspect) }));
  videos.filter((v) => v.preview).slice(0, 2).forEach((v) => add('crt', { v, label: `${v.title} · playing` }));
  videos.slice(0, 3).forEach((v) => add('cd', { v, label: v.title }));

  // spread them through the space: alternate sides so the middle stays open for the focus plane
  const order = items.map((it, i) => [r(), it]).sort((a, b) => a[0] - b[0]).map(([, it]) => it);
  order.forEach((it, i) => {
    it.z = 0.6 + (i / order.length) * DEPTH;
    const side = i % 2 ? 1 : -1;
    it.x = side * (0.22 + r() * 1.05) + (r() - 0.5) * 0.2;
    it.y = (r() - 0.5) * 1.15;
    it.base = it.kind === 'cd' ? 0.42 : it.kind === 'crt' ? 0.62 : 0.78 + r() * 0.3;   // width at distance F, in viewport-heights
  });

  box.innerHTML = order.map((it, i) => {
    const common = `data-i="${i}" aria-label="${esc(it.label)}${it.v ? ', play' : ''}"`;
    if (it.kind === 'crt') return `<button type="button" class="lb lb--crt" ${common}><span class="lb-crt"><span class="lb-crt__screen"><video muted loop playsinline preload="none" data-src="${esc(it.v.preview)}"></video><i class="lb-crt__scan"></i></span><span class="lb-crt__chin"><i></i></span></span></button>`;
    if (it.kind === 'cd') return `<button type="button" class="lb lb--cd" ${common}><span class="lb-cd"></span></button>`;
    return `<button type="button" class="lb lb--frame" ${common} style="aspect-ratio:${it.ratio}"><img alt="" decoding="async" loading="lazy"></button>`;
  }).join('') + '<p class="tbox lb-cap" aria-hidden="true"></p>';
  order.forEach((it, i) => {
    it.el = box.children[i];
    if (it.kind === 'still') it.el.querySelector('img').src = it.f.image;
    else if (it.kind === 'video') posterFor(it.v, { width: 960 }).then((u) => { it.el.querySelector('img').src = u; });
    else if (it.kind === 'cd') posterFor(it.v, { width: 480 }).then((u) => { it.el.querySelector('.lb-cd').style.backgroundImage = `url("${u}")`; });
  });
  const cap = box.querySelector('.lb-cap');

  /* ---------- the camera ---------- */
  let cz = 0, vz = 0, mx = 0, my = 0, tmx = 0, tmy = 0, running = false, raf = 0, last = 0, t = 0, focused = null;
  const push = (d) => { vz += d; };
  box.addEventListener('wheel', (e) => { e.preventDefault(); push(Math.max(-1.2, Math.min(1.2, e.deltaY / 380))); }, { passive: false });
  let ty = null;
  box.addEventListener('touchstart', (e) => { ty = e.touches[0].clientY; }, { passive: true });
  box.addEventListener('touchmove', (e) => { if (ty == null) return; const y = e.touches[0].clientY; push((ty - y) / 160); ty = y; }, { passive: true });
  box.addEventListener('touchend', () => { ty = null; });
  addEventListener('pointermove', (e) => { tmx = e.clientX / innerWidth - 0.5; tmy = e.clientY / innerHeight - 0.5; }, { passive: true });
  box.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'PageDown') { push(1.2); e.preventDefault(); }
    if (e.key === 'ArrowUp' || e.key === 'PageUp') { push(-1.2); e.preventDefault(); }
  });
  // tabbing to a frame flies the camera to it
  box.addEventListener('focusin', (e) => {
    const it = order[+e.target.closest('.lb')?.dataset.i];
    if (!it) return;
    const d = wrap(it.z - cz);
    cz += d - FOCUS;
  });
  box.addEventListener('click', (e) => {
    const b = e.target.closest('.lb');
    const it = b && order[+b.dataset.i];
    if (!it?.v) return;
    player.open(it.v, { from: b, kind: 'thumb', queue: videos });
  });

  const wrap = (d) => ((d % DEPTH) + DEPTH) % DEPTH;

  function frame(now) {
    raf = 0;
    if (!running) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now; t += dt;
    const calm = reducedMotion();
    if (!calm) cz += dt * 0.16;                 // a slow drift forward, always
    cz += vz * Math.min(1, dt * 6); vz *= Math.exp(-dt * 4.5);
    mx += (tmx - mx) * Math.min(1, dt * 3); my += (tmy - my) * Math.min(1, dt * 3);
    const W = innerWidth, H = innerHeight, cx = W / 2, cy = H * 0.52;
    let best = null, bestScore = 1e9;
    for (const it of order) {
      const d = 0.35 + wrap(it.z - cz - 0.35);            // distance in front of the camera, looping
      const s = FOCUS / d;                                   // 1 at the focus plane, bigger nearer, smaller further
      const w = it.base * H * 0.42 * s * (W < 700 ? 0.7 : 1);
      const px = cx + (it.x * W * 0.42 - mx * 70) * s, py = cy + (it.y * H * 0.4 - my * 40) * s;
      const sway = calm ? 0 : Math.sin(t * 0.5 + it.sway) * 2.5;
      const fade = Math.min(1, (DEPTH - d) / 1.6) * Math.min(1, (d - 0.35) / 1.1) * (d < 1.4 ? 0.75 : 1);
      it.el.style.width = `${w.toFixed(1)}px`;
      it.el.style.transform = `translate(${(px - w / 2).toFixed(1)}px, ${(py - w * (it.kind === 'cd' ? 0.5 : 0.38)).toFixed(1)}px) rotate(${(it.tilt * 0.5 + sway).toFixed(2)}deg)`;
      it.el.style.opacity = Math.max(0, fade).toFixed(3);
      it.el.style.zIndex = String(Math.round(1000 - d * 80));
      it.el.style.visibility = fade <= 0.01 || px < -w || px > W + w ? 'hidden' : 'visible';
      // depth of field: sharp at the focus plane, heavy blur near the camera, softer blur far away
      const off = d - FOCUS;
      const o2 = Math.sign(off) * Math.max(0, Math.abs(off) - 0.45);    // a little depth that stays sharp
      const blur = Math.round(o2 < 0 ? Math.min(14, -o2 * 6) : Math.min(6, o2 * 1.1));
      if (blur !== it.blur) { it.el.style.filter = blur ? `blur(${blur}px)` : 'none'; it.blur = blur; }
      // which one is "in focus": closest to the focus plane and near the middle of the screen
      const score = Math.abs(off) * 3 + Math.abs(px - cx) / W + Math.abs(py - cy) / H;
      if (it.kind !== 'cd' && fade > 0.6 && score < bestScore) { bestScore = score; best = { it, px, py, w }; }
      // the little CRTs play only while they're near the focus plane
      if (it.kind === 'crt') {
        const vid = it.el.querySelector('video');
        const on = Math.abs(off) < 2.4 && fade > 0.3;
        if (on && vid.paused) { if (!vid.src) vid.src = vid.dataset.src; vid.play().catch(() => {}); }
        else if (!on && !vid.paused) vid.pause();
      }
    }
    if (best && best.it !== focused) {
      focused = best.it;
      cap.textContent = focused.label;
      cap.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'steps(3, end)' });
    }
    if (best) {
      const right = best.px < W * 0.62;
      cap.style.transform = `translate(${Math.round(right ? best.px + best.w * 0.5 + 14 : best.px - best.w * 0.5 - 14 - cap.offsetWidth)}px, ${Math.round(best.py - 20)}px)`;
    }
  }

  return {
    start() { if (running) return; running = true; last = 0; raf = requestAnimationFrame(frame); },
    stop() { running = false; cancelAnimationFrame(raf); raf = 0; box.querySelectorAll('video').forEach((v) => v.pause()); },
  };
}

function ratio(a) {
  const [w, h] = String(a || '4:3').split(':').map(Number);
  return w && h ? `${w} / ${h}` : '4 / 3';
}
