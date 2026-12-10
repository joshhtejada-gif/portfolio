// The print look's living grain: each display text gets one of four distress patterns (#print-1…4 in
// index.html), so no two quotes look copy-pasted, and every ~120 ms the speckle noise is re-seeded so the ink
// flickers like old film. The flicker rests while a video plays and under reduced motion.
import { reducedMotion } from './ui.js';

const SEL = '.q, .pc__word, .pc__sub, .pc__menu a, .tpl-head__left, [data-head-right], .sticky, .contact__line, .lb-hint, .vlock__txt';

export function initPrint() {
  const assign = () => document.querySelectorAll(SEL).forEach((el, i) => { if (!el.dataset.print) el.dataset.print = String((i % 4) + 1); });
  assign();
  new MutationObserver(assign).observe(document.querySelector('.pages'), { childList: true, subtree: true });
  const grains = [...document.querySelectorAll('.print-grain')];
  let busy = false, k = 0;
  document.addEventListener('media:state', (e) => { busy = !!e.detail?.open; });
  const phone = matchMedia('(max-width: 699px)').matches;
  setInterval(() => {
    if (busy || document.hidden || reducedMotion()) return;
    k++;
    grains.forEach((g, i) => g.setAttribute('seed', String(((k + i * 3) % 12) + 1)));
  }, phone ? 240 : 120);
}
