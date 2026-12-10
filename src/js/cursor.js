// The cursor: the classic white pixel arrow (hand on hoverable things, instant swap), a short
// trail of fading ghost arrows, a tiny 2-frame pixel burst on click, and the hourglass while
// the page loads. The arrow and hand are real CSS cursors, so they never lag.

import { reducedMotion } from './ui.js';
import { cursors } from './pixelart.js';

const GHOSTS = 5;

export function initCursor() {
  const root = document.documentElement;
  const c = cursors();
  const pick = (hi, lo) => (CSS.supports('cursor', hi) ? hi : lo);
  root.style.setProperty('--cur-arrow', pick(c.arrowHi, c.arrow));
  root.style.setProperty('--cur-hand', pick(c.handHi, c.hand));
  root.style.setProperty('--cur-wait', pick(c.waitHi, c.wait));
  root.classList.add('has-pixel-cursor');

  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (!fine) return { busy: () => {} };

  // ghost trail
  const layer = document.createElement('div');
  layer.className = 'ghosts';
  layer.setAttribute('aria-hidden', 'true');
  layer.innerHTML = Array.from({ length: GHOSTS }, () => `<i style="background-image:url(${c.arrowImg})"></i>`).join('');
  document.body.append(layer);
  const ghosts = [...layer.children];
  const hist = [];
  let pos = null, raf = 0, still = 0;
  const step = () => {
    raf = 0;
    if (!pos) return;
    hist.unshift({ ...pos });
    if (hist.length > GHOSTS * 2 + 1) hist.length = GHOSTS * 2 + 1;
    let moving = false;
    ghosts.forEach((g, i) => {
      const h = hist[(i + 1) * 2] || hist[hist.length - 1];
      const off = Math.hypot(h.x - pos.x, h.y - pos.y);
      if (off > 2) moving = true;
      g.style.transform = `translate3d(${h.x}px, ${h.y}px, 0)`;
      g.style.opacity = off > 2 ? String(0.42 - i * 0.08) : '0';
    });
    if (moving || ++still < 12) raf = requestAnimationFrame(step);
  };
  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || reducedMotion()) return;
    pos = { x: e.clientX, y: e.clientY };
    still = 0;
    if (!raf) raf = requestAnimationFrame(step);
  }, { passive: true });

  // click burst
  addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse') return;
    const b = document.createElement('i');
    b.className = 'burst';
    b.setAttribute('aria-hidden', 'true');
    b.style.left = `${e.clientX}px`;
    b.style.top = `${e.clientY}px`;
    document.body.append(b);
    setTimeout(() => b.remove(), 170);
  }, { passive: true });

  // hourglass "for a beat"
  let bt = 0;
  const busy = (ms = 600) => {
    root.classList.add('is-busy');
    clearTimeout(bt);
    bt = setTimeout(() => root.classList.remove('is-busy'), ms);
  };
  return { busy };
}
