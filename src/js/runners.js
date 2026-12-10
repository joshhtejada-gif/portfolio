// The row of running figures on the home computer's screen, drawn from scratch: an 8-pose stride cycle
// built from joint angles and drawn as thick, round-capped SVG strokes, so each figure reads as a solid
// silhouette. Each runner is a step further into the stride (a little motion study), glowing like a CRT,
// stepping at 10 fps (stop-motion) through ticker.js.

import { onTick } from './ticker.js';
import { reducedMotion } from './ui.js';

const N = 8;   // poses per stride
const LEN = { torso: 15, thigh: 11.5, shin: 11.5, foot: 3.6, upper: 8, fore: 7.5, head: 4.7 };
const f = (n) => n.toFixed(1);

/** One pose: SVG path data (limbs + torso) and the head circle, in a 60×60 box, facing right. */
function pose(t) {
  const a = t * Math.PI * 2;
  const hip = [27, 33 - 1.6 * Math.abs(Math.sin(a))];          // the body rises at mid-stride
  const lean = 0.24;
  const sh = [hip[0] + Math.sin(lean) * LEN.torso, hip[1] - Math.cos(lean) * LEN.torso];
  const head = [sh[0] + Math.sin(lean) * 6.4 + 0.6, sh[1] - Math.cos(lean) * 6.4];
  const at = (p, ang, len) => [p[0] + Math.sin(ang) * len, p[1] + Math.cos(ang) * len];
  const leg = (ph) => {
    const th = 0.62 * Math.sin(ph) + 0.06;                                  // thigh swing (+ = forward)
    const kn = 0.18 + 1.5 * Math.pow(Math.max(0, Math.cos(ph)), 1.3);       // knee folds most mid-swing
    const knee = at(hip, th, LEN.thigh), ankle = at(knee, th - kn, LEN.shin);
    const toe = [ankle[0] + Math.cos(th - kn) * LEN.foot, ankle[1] - Math.sin(th - kn) * LEN.foot];
    return `M${f(hip[0])} ${f(hip[1])}L${f(knee[0])} ${f(knee[1])}L${f(ankle[0])} ${f(ankle[1])}L${f(toe[0])} ${f(toe[1])}`;
  };
  const arm = (ph) => {
    const up = -0.8 * Math.sin(ph);                                        // arms swing against the legs
    const elbow = at(sh, up, LEN.upper), hand = at(elbow, up + 1.55, LEN.fore);
    return `M${f(sh[0])} ${f(sh[1])}L${f(elbow[0])} ${f(elbow[1])}L${f(hand[0])} ${f(hand[1])}`;
  };
  return {
    d: [leg(a), leg(a + Math.PI), arm(a), arm(a + Math.PI), `M${f(hip[0])} ${f(hip[1])}L${f(sh[0])} ${f(sh[1])}`].join(''),
    head,
  };
}
const POSES = Array.from({ length: N }, (_, k) => pose(k / N));

function figure(color, stroke, filter) {
  return `<g class="runner" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round"${filter ? ` filter="url(#${filter})"` : ''}>
    <path/><circle fill="${color}" stroke="none"/></g>`;
}
function draw(g, p) {
  g.firstElementChild.setAttribute('d', p.d);
  const c = g.lastElementChild;
  c.setAttribute('cx', f(p.head[0])); c.setAttribute('cy', f(p.head[1])); c.setAttribute('r', LEN.head);
}

/** The row on the home computer's screen. */
export function mountScreenRunners(box) {
  const COLORS = ['#ff8a3d', '#ff5fa8', '#ffd84a', '#9cf24e', '#4fe0ff', '#5b8cff'];
  const n = COLORS.length, w = 60;
  box.innerHTML = `<svg viewBox="0 0 ${n * w * 0.78 + 14} 60" preserveAspectRatio="xMidYMid meet" width="100%" height="100%">
    <defs><filter id="run-glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
    ${COLORS.map((c, i) => `<g transform="translate(${i * w * 0.78} 0)">${figure(c, 5.2, 'run-glow')}</g>`).join('')}</svg>`;
  const gs = [...box.querySelectorAll('.runner')];
  const paint = (tick) => gs.forEach((g, i) => draw(g, POSES[(tick + i) % N]));
  paint(0);
  onTick((tick) => { if (!reducedMotion() && box.isConnected && box.offsetParent) paint(tick); });
}
