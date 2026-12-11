// Home: the strip of CDs across the middle of the screen (the A24-style strip, bigger).
// - edge CDs ~120px, the ones near the centre up to ~400px; they scatter a little in depth
//   and alternate in front of / behind the home computer
// - the wheel (and sideways swipes, arrow keys) drives the strip with inertia (lerp 0.08);
//   CDs turn a few degrees and shift in depth as they pass the centre
// - every CD bobs 4–8px and spins slowly (one turn / 20 s)
// - hover (or tap-and-hold on phones): grows ~1.5× with a small overshoot and jumps to the
//   very front, spins fast, rainbow sheen + electric-blue glow, neighbours slide apart, and an
//   XP tooltip shows the title, year and the whole 4:3 frame
// - click: plays it in the media player (the CD flies there)

import { $, esc, pad, reducedMotion, rng } from './ui.js';
import { posterFor } from './posters.js';

export function initCds({ featured, videos }, { player }) {
  const box = $('[data-cds]');
  const list = [...featured, ...videos.filter((v) => !featured.includes(v))];
  const n = list.length;
  if (!n) return null;

  const tip = document.createElement('div');
  tip.className = 'tooltip cd-tip';
  tip.hidden = true;
  tip.setAttribute('aria-hidden', 'true');
  tip.innerHTML = '<img alt=""><b></b><span></span>';
  document.body.append(tip);

  let W = 0, H = 0, base = 120, spacing = 130, sigma = 200, peak = 2.3, cy = 0, T = 0, discs = [], current = null;
  let target = 0, offset = 0, vel = 0, dim = 0, dimTarget = 0, raf = 0, last = 0, hot = null;
  const r = rng(13);

  function build() {
    W = innerWidth; H = innerHeight;
    const phone = W < 700;
    base = phone ? Math.round(W * 0.2) : Math.round(Math.min(130, Math.max(96, H * 0.13)));
    peak = phone ? (W * 0.66) / base - 1 : Math.min(400, H * 0.44) / base - 1;   // centre CD ≈ 70% of a phone, ≈ 360–420px on desktop
    spacing = base * 1.2;
    sigma = phone ? W * 0.3 : W * 0.15;
    cy = H * (phone ? 0.68 : 0.665);
    const copies = Math.max(2, Math.ceil(16 / n));
    T = n * copies;
    box.style.setProperty('--s0', `${base}px`);
    box.innerHTML = Array.from({ length: T }, (_, k) => {
      const v = list[k % n];
      return `<button class="disc" type="button" tabindex="-1" data-k="${k}" aria-label="Play ${esc(v.title)}, ${esc(v.year)}">
        <span class="disc__lift"><span class="disc__shadow"></span><span class="disc__spin"><span class="disc__art"></span><span class="disc__holo"></span></span></span>
      </button>`;
    }).join('');
    discs = [...box.querySelectorAll('.disc')].map((el, k) => ({
      el, k, v: list[k % n], front: k % 2 === 0, z0: (r() - 0.5) * 90, rot0: (r() - 0.5) * 10,
      bobA: 4 + r() * 4, bobP: 6 + r() * 4, bobPh: r() * Math.PI * 2, h: 0, hv: 0,
    }));
    discs.forEach((d) => {
      const art = d.el.querySelector('.disc__art');
      art.style.animationDelay = `-${(r() * 20).toFixed(1)}s`;
      posterFor(d.v, { width: 640 }).then((u) => { art.style.backgroundImage = `url("${u}")`; });  // a centre crop of the 4:3 frame
    });
    current = null;
    run();
  }

  const wrap = (x, m) => ((x % m) + m) % m;
  const relOf = (k) => wrap(k - offset + T / 2, T) - T / 2;

  function frame(now) {
    raf = 0;
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    const calm = reducedMotion();
    const prev = offset;
    offset += (target - offset) * (calm ? 1 : 1 - Math.pow(1 - 0.08, dt * 60));
    if (Math.abs(target - offset) < 0.0005) offset = target;
    vel = dt ? (offset - prev) / dt : 0;
    dim += (dimTarget - dim) * (calm ? 1 : 1 - Math.pow(1 - 0.18, dt * 60));
    const t = now / 1000;

    // the hover grow: a little spring, so it overshoots a touch on the way in
    let hotX = null, hotGrow = 0;
    for (const d of discs) {
      const goal = d === hot ? 1 : 0;
      if (calm) d.h = goal;
      else { d.hv += (goal - d.h) * 240 * dt; d.hv *= Math.exp(-17 * dt); d.h += d.hv * dt; } // ~10% overshoot, settles in ~0.3 s
    }
    const layout = discs.map((d) => {
      const rel = relOf(d.k);
      const x = W / 2 + rel * spacing * (1 + 1.15 * Math.exp(-(rel * rel) / 3));
      const dx = x - W / 2;
      const s = 1 + peak * Math.exp(-(dx * dx) / (2 * sigma * sigma));
      if (d.h > 0.01 && (hotX === null || d === hot)) { hotX = x; hotGrow = s * base * 0.5 * d.h; }
      return { d, rel, x, s };
    });
    let best = null, bestD = Infinity;
    for (const { d, rel, x, s } of layout) {
      const c = (s - 1) / peak;
      // neighbours slide apart to make room for the hovered CD
      const push = hotX !== null && d.h < 0.5 ? Math.sign(x - hotX) * hotGrow * 0.55 * Math.exp(-((x - hotX) ** 2) / (2 * (base * 2.6) ** 2)) : 0;
      const scale = s * (1 + 0.5 * d.h);
      const size = base * scale;
      const bob = calm ? 0 : Math.sin((t * 2 * Math.PI) / d.bobP + d.bobPh) * d.bobA;
      const y = cy + bob + ((d.k % 3) - 1) * base * 0.16 * (1 - c);
      const picked = d.el.classList.contains('is-picked');
      const z = d.z0 * (1 - c * 0.6) + c * 60 - (picked ? 0 : dim * 160);
      const rotY = Math.max(-16, Math.min(16, -rel * 9)) * c * (1 - d.h);
      const rotZ = (d.rot0 * (1 - c * 0.5) + Math.max(-8, Math.min(8, vel * 3)) * c) * (1 - d.h);
      d.el.style.transform = `translate3d(${(x + push - base / 2).toFixed(1)}px, ${(y - base / 2).toFixed(1)}px, 0) perspective(1200px) translateZ(${z.toFixed(1)}px) rotateY(${rotY.toFixed(1)}deg) rotateZ(${rotZ.toFixed(1)}deg) scale(${scale.toFixed(3)})`;
      d.el.style.zIndex = d.h > 0.02 ? '100' : String(d.front ? 20 + Math.round(c * 12) : 1 + Math.round(c * 11));
      d.el.style.visibility = Math.abs(x - W / 2) > W / 2 + size / 2 + 20 ? 'hidden' : '';
      if (Math.abs(rel) < bestD) { bestD = Math.abs(rel); best = d; }
      if (d === hot) placeTip(x + push, y - size / 2, size);
    }
    if (best && best !== current) {
      const had = current && document.activeElement === current.el;
      current?.el.setAttribute('tabindex', '-1');
      best.el.setAttribute('tabindex', '0');
      if (had) best.el.focus({ preventScroll: true });
      current = best;
    }
    if (!document.hidden && box.offsetParent !== null) raf = requestAnimationFrame(frame);
  }
  function run() { if (!raf) { last = 0; raf = requestAnimationFrame(frame); } }

  /* ---------- hover / hold ---------- */
  function setHot(d) {
    if (hot === d) return;
    hot?.el.classList.remove('is-hot');
    hot = d;
    if (!d) { tip.hidden = true; document.dispatchEvent(new CustomEvent('cd:hover', { detail: null })); return; }
    d.el.classList.add('is-hot');
    tip.querySelector('b').textContent = d.v.title;
    tip.querySelector('span').textContent = `${d.v.year}${d.v.runtime ? ` · ${d.v.runtime}` : ''}`;
    posterFor(d.v, { width: 640 }).then((u) => { if (hot === d) tip.querySelector('img').src = u; });
    tip.hidden = false;
    tip.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: 'steps(2, end)' });
    document.dispatchEvent(new CustomEvent('cd:hover', { detail: { el: d.el } }));
    run();
  }
  function placeTip(x, top, size) {
    if (tip.hidden) return;
    const w = tip.offsetWidth || 214, h = tip.offsetHeight || 200;
    let tx = x + size * 0.36, ty = top - h * 0.2;
    if (tx + w > innerWidth - 8) tx = x - size * 0.36 - w;
    tx = Math.max(8, tx); ty = Math.max(48, Math.min(innerHeight - h - 8, ty));
    tip.style.transform = `translate(${Math.round(tx)}px, ${Math.round(ty)}px)`;
  }
  const discOf = (e) => { const b = e.target.closest?.('.disc'); return b ? discs[+b.dataset.k] : null; };
  box.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse') setHot(discOf(e)); });
  box.addEventListener('pointerout', (e) => { if (e.pointerType === 'mouse' && !e.relatedTarget?.closest?.('.disc')) setHot(null); });
  box.addEventListener('focusin', (e) => setHot(discOf(e)));
  box.addEventListener('focusout', () => setHot(null));

  /* ---------- driving the strip: wheel, swipe/drag, keys ---------- */
  const page = box.closest('.page');
  page.addEventListener('wheel', (e) => {
    if (document.documentElement.classList.contains('is-modal')) return;
    e.preventDefault();
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    target += d / 260;
    run();
  }, { passive: false });

  let drag = null, glide = 0, suppress = false, hold = 0;
  box.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    cancelAnimationFrame(glide);
    drag = { x: e.clientX, y: e.clientY, t0: target, moved: false, lx: e.clientX, lt: performance.now(), v: 0 };
    if (e.pointerType !== 'mouse') {
      const d = discOf(e);
      clearTimeout(hold);
      hold = setTimeout(() => { if (drag && !drag.moved) { setHot(d); drag.held = true; } }, 450);   // tap-and-hold = hover
    }
  });
  addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(e.clientY - drag.y)) { drag.moved = true; clearTimeout(hold); setHot(null); }
    if (!drag.moved) return;
    const now = performance.now();
    drag.v = (-(e.clientX - drag.lx) / spacing) / Math.max(1, now - drag.lt) * 1000;
    drag.lx = e.clientX; drag.lt = now;
    target = drag.t0 - dx / spacing;
    run();
  }, { passive: true });
  const end = () => {
    clearTimeout(hold);
    if (!drag) return;
    const d = drag;
    drag = null;
    if (d.held) { suppress = true; setTimeout(() => { suppress = false; setHot(null); }, 900); return; }
    if (!d.moved) return;
    suppress = true; setTimeout(() => { suppress = false; }, 0);
    let v = reducedMotion() ? 0 : d.v, lt = performance.now();
    const step = (now) => {
      const dt = (now - lt) / 1000; lt = now;
      v *= Math.pow(0.9, dt * 60);
      if (Math.abs(v) > 0.4) { target += v * dt; run(); glide = requestAnimationFrame(step); }
      else { target = Math.round(target); run(); }
    };
    glide = requestAnimationFrame(step);
  };
  addEventListener('pointerup', end);
  addEventListener('pointercancel', end);

  box.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); target = Math.round(target) + (e.key === 'ArrowRight' ? 1 : -1); run(); }
  });

  box.addEventListener('click', (e) => {
    const d = discOf(e);
    if (!d || suppress) return;
    setHot(null);
    player.open(d.v, { from: d.el, kind: 'disc', queue: list, strip: api });
  });

  const api = {
    setPicked(el) {
      discs.forEach((d) => d.el.classList.toggle('is-picked', d.el === el));
      dimTarget = el ? 1 : 0;
      box.classList.toggle('is-dim', !!el);
      run();
    },
    elFor(v) {
      let best = null, bd = Infinity;
      for (const d of discs) if (d.v === v && d.el.style.visibility !== 'hidden') { const a = Math.abs(relOf(d.k)); if (a < bd) { bd = a; best = d.el; } }
      return best;
    },
    run,
    caption: () => current && `${pad((current.k % n) + 1)} / ${pad(n)} · ${current.v.title}`,
  };

  let rt = 0;
  addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(build, 150); });
  build();
  return api;
}
