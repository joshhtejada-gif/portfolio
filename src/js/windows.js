// Old-OS windows. Every .win opens with the outline zoom (a wireframe rectangle grows, then
// the window snaps in, 250 ms, choppy), drags by its title bar, minimizes by zooming into
// its taskbar tab, and its title bar flickers grey → blue once when it takes focus.
// A slight 8 s float lives in CSS.

import { $$, reducedMotion, sfx } from './ui.js';

const rectOf = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; };

/** The wireframe zoom between two rectangles (plus a trailing second outline, like the old OS). */
export function zoom(from, to, { dur = 250 } = {}) {
  if (reducedMotion() || !from || !to) return Promise.resolve();
  const frames = (r) => ({ left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  const runs = [0, 45].map((delay) => {
    const o = document.createElement('div');
    o.className = 'zoom-outline';
    Object.assign(o.style, frames(from));
    document.body.append(o);
    const a = o.animate([frames(from), frames(to)], { duration: dur, delay, easing: 'steps(6, end)', fill: 'both' });
    return a.finished.catch(() => {}).then(() => o.remove());
  });
  return runs[0];
}

let topZ = 10;
const listeners = new Set();
export const onWindowChange = (fn) => listeners.add(fn);
const emit = (win, what) => listeners.forEach((fn) => fn(win, what));

export function focus(win) {
  if (!win || win.classList.contains('is-active')) return;
  $$('.win.is-active').forEach((w) => w.classList.remove('is-active'));
  win.classList.add('is-active');
  if (win.id !== 'player') win.style.zIndex = String(++topZ); // the player keeps its own level, above the taskbar
  if (!reducedMotion()) {
    win.classList.remove('is-flick'); void win.offsetWidth; win.classList.add('is-flick');
    setTimeout(() => win.classList.remove('is-flick'), 380);
  }
}

export async function open(win, from) {
  sfx(win.classList.contains('win--warn') ? 'ding' : 'open');
  if (!win || win.classList.contains('is-open')) return;
  const to = rectOf(win);
  const start = from || { left: to.left + to.width / 2 - 60, top: to.top + Math.min(to.height / 2, 120) - 14, width: 120, height: 28 };
  win.classList.add('is-opening');
  await zoom(start, to);
  win.classList.remove('is-closed', 'is-opening');
  win.classList.add('is-open');
  emit(win, 'open');
}

export async function minimize(win, toRect) {
  if (!win || win.classList.contains('is-min')) return;
  const from = rectOf(win);
  win.classList.add('is-min');
  win.classList.remove('is-active');
  emit(win, 'min');
  await zoom(from, toRect);
}

export async function restore(win, fromRect) {
  if (!win) return;
  if (!win.classList.contains('is-min')) return open(win, fromRect);
  win.classList.remove('is-min');
  win.classList.add('is-opening');
  const to = rectOf(win);
  await zoom(fromRect, to);
  win.classList.remove('is-opening', 'is-closed');
  win.classList.add('is-open');
  emit(win, 'restore');
  focus(win);
}

/** Drag by the title bar (mouse/pen only). Moves the window through --dx/--dy. */
export function makeDraggable(win) {
  const bar = win.querySelector('.win__bar');
  if (!bar) return;
  let start = null;
  bar.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.pointerType === 'touch' || e.target.closest('button')) return;
    focus(win);
    start = { x: e.clientX, y: e.clientY, dx: win._dx || 0, dy: win._dy || 0 };
    bar.setPointerCapture(e.pointerId);
    win.classList.add('is-dragging');
  });
  bar.addEventListener('pointermove', (e) => {
    if (!start) return;
    win._dx = Math.round(start.dx + e.clientX - start.x);
    win._dy = Math.round(start.dy + e.clientY - start.y);
    win.style.setProperty('--dx', `${win._dx}px`);
    win.style.setProperty('--dy', `${win._dy}px`);
  });
  const end = () => { start = null; win.classList.remove('is-dragging'); };
  bar.addEventListener('pointerup', end);
  bar.addEventListener('pointercancel', end);
  bar.addEventListener('dblclick', (e) => {
    if (e.target.closest('button')) return;
    win._dx = win._dy = 0;
    win.style.removeProperty('--dx');
    win.style.removeProperty('--dy');
  });
}

/** Wire up every .win. Windows inside sections stay hidden until they scroll into view. */
export function initWindows({ tabRect }) {
  const wins = $$('.win[data-win]');
  for (const win of wins) {
    win.classList.add('is-closed');
    makeDraggable(win);
    win.addEventListener('pointerdown', () => focus(win));
    win.querySelector('[data-min]')?.addEventListener('click', () => minimize(win, tabRect(win)));
    win.querySelector('[data-close]')?.addEventListener('click', () => { minimize(win, tabRect(win)); emit(win, 'close'); });
    win.querySelector('[data-max]')?.addEventListener('click', () => win.classList.toggle('is-max'));
  }
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      io.unobserve(e.target);
      open(e.target);
    }
  }, { threshold: 0.12 });
  wins.forEach((w) => io.observe(w));
  return wins;
}
