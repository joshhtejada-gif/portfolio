// The typewriter ink's living grain: each display text gets one of four ink patterns (#print-1…4 in
// index.html), so no two lines look copy-pasted, and every ~120 ms the speckle noise is re-seeded so the ink
// flickers like old film. Static display text is struck letter by letter here (typewriter.js).
// The flicker rests while a video plays and under reduced motion.
import { reducedMotion } from './ui.js';
import { ink } from './typewriter.js';

const SEL = '.pc__word, .pc__sub, .pc__menu a, .tpl-head__left, [data-head-right], .sticky, .contact__line, .lb-hint, .vlock__txt';

export function initPrint() {
  const assign = () => document.querySelectorAll(SEL).forEach((el, i) => { if (!el.dataset.print) el.dataset.print = String((i % 4) + 1); });
  assign();
  document.querySelectorAll('.pc__word, .pc__sub, .pc__menu a, .sticky, .contact__line, .lb-hint').forEach((el) => ink(el));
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
