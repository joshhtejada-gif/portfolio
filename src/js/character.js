// The character, exactly as drawn (only his white background removed), standing on the
// taskbar and pacing back and forth in stop-motion:
// - 12px per step at 10 fps; each step bounces 3–4px with a ±2° rock, alternating sides,
//   and a slight squash (scaleY .97) on every landing
// - at a screen edge: stops ~0.5 s, flips in one frame, walks back
// - every 15–25 s stops for 2–3 s and tilts toward you (2 frames)
// - if the cursor gets close: stops and hops (8px, 2 frames)
// - his outline boils: the displacement filter changes seed every ~100 ms
// Reduced motion: he stands still (the boil, an ambient loop, stays).
// If more poses are added later (assets/character/frames/walk-*.png), swap them in setPose().

import { reducedMotion, onReducedMotionChange } from './ui.js';

const FPS = 10, STEP = 12;

export function initCharacter() {
  const guy = document.querySelector('.guy');
  const body = guy?.querySelector('.guy__body');
  const seed = document.querySelector('#guy-boil feTurbulence');
  if (!guy || !body) return { dance() {} };

  let x = Math.round(innerWidth * 0.62), dir = -1, f = 0;
  let state = 'walk', until = 0, nextStop = performance.now() + 15000 + Math.random() * 10000, hopCool = 0;
  let dancing = false;
  const W = () => guy.offsetWidth || 90;

  const pose = (by, rot, sy = 1) => {
    body.style.transform = `translateY(${by}px) rotate(${rot}deg) scale(${dir}, ${sy})`;
  };
  const place = () => { guy.style.transform = `translate3d(${x}px, 0, 0)`; };

  const tick = () => {
    if (document.hidden) return;
    const now = performance.now();
    if (seed) seed.setAttribute('seed', String((f * 7) % 97 + 1));
    f++;
    if (reducedMotion()) { pose(0, 0); return; }

    if (dancing) { // small bounce in place to the beat (used while a video plays)
      const b = [0, -4, 0, -2][f % 4];
      pose(b, f % 2 ? 1.5 : -1.5, b === 0 ? 0.97 : 1);
      return;
    }
    if (state === 'hop') {
      const k = Math.round((until - now) / (1000 / FPS));
      pose(k > 2 ? -8 : 0, 0, k > 2 ? 1 : 0.95);
      if (now >= until) state = 'walk';
      return;
    }
    if (state === 'edge' || state === 'look') {
      if (state === 'look') {
        const t = until - now;
        pose(t > 600 ? -2 : 0, t > 600 ? -4 : 0); // 2-frame tilt toward the viewer, then back
      } else pose(0, 0);
      if (now >= until) {
        if (state === 'edge') dir = -dir; // flip in one frame
        state = 'walk';
        nextStop = now + 15000 + Math.random() * 10000;
      }
      return;
    }
    // walking
    const max = innerWidth - W() - 8;
    x += dir * STEP;
    if (x <= 8 || x >= max) {
      x = Math.max(8, Math.min(max, x));
      state = 'edge'; until = now + 500;
      pose(0, 0);
      place();
      return;
    }
    if (now >= nextStop) { state = 'look'; until = now + 2000 + Math.random() * 1000; }
    const phase = f % 4; // up-left, land, up-right, land
    if (phase === 0) pose(-4, -2);
    else if (phase === 2) pose(-3, 2);
    else pose(0, 0, 0.97);
    place();
  };
  place();
  pose(0, 0);
  setInterval(tick, 1000 / FPS);

  addEventListener('pointermove', (e) => {
    if (reducedMotion() || state === 'hop' || state === 'edge') return;
    const r = guy.getBoundingClientRect();
    const d = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
    const now = performance.now();
    if (d < 130 && now > hopCool) { state = 'hop'; until = now + 4 * (1000 / FPS); hopCool = now + 2500; }
  }, { passive: true });

  // a UFO or a shooting star: he turns toward it, hops, and stops to watch for a moment
  document.addEventListener('sky:event', (e) => {
    if (reducedMotion() || dancing) return;
    const r = guy.getBoundingClientRect(), sx = e.detail?.x ?? innerWidth / 2;
    dir = sx < r.left + r.width / 2 ? -1 : 1;
    const now = performance.now();
    state = 'hop'; until = now + 4 * (1000 / FPS);
    setTimeout(() => { if (state === 'walk' || state === 'hop') { state = 'look'; until = performance.now() + 2200; } }, 420);
  });

  addEventListener('resize', () => { x = Math.min(x, innerWidth - W() - 8); place(); });
  // when a video plays he bounces in place to the beat
  document.addEventListener('media:state', (e) => { dancing = !!e.detail?.playing; });
  onReducedMotionChange(() => { pose(0, 0); place(); });

  return { dance(on) { dancing = !!on; } };
}
