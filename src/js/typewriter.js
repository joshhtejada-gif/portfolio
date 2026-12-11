// The typewriter look for display text: every letter is its own keystroke. It sits a little off the baseline
// and carries more or less ink, as if each key was struck a little differently (a seeded pattern per element,
// so no two lines look the same). typeOn() types an element out letter by letter: each key lands with a tiny
// jolt, and every line break snaps like a carriage return. Spaces stay plain text so lines still wrap.

import { reducedMotion, rng, sfx, sleep } from './ui.js';

const seedOf = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/** Wrap each letter of el's text in a .tw span with its own baseline shift and ink weight. */
export function ink(el) {
  if (el.dataset.inked) return [...el.querySelectorAll('.tw')];
  el.dataset.inked = '1';
  const r = rng(seedOf(el.textContent || 'x'));
  const walk = (node) => {
    for (const n of [...node.childNodes]) {
      if (n.nodeType === 3) {
        const frag = document.createDocumentFragment();
        let word = null;                      // letters of one word stay together (no line break inside a word)
        for (const ch of n.data) {
          if (/\s/.test(ch)) { word = null; frag.append(ch); continue; }
          if (!word) { word = document.createElement('span'); word.className = 'tw-w'; frag.append(word); }
          const s = document.createElement('span');
          s.className = 'tw';
          s.textContent = ch;
          const heavy = r() < 0.16, faint = !heavy && r() < 0.18;
          s.style.cssText = `--dy:${((r() - 0.5) * 0.07).toFixed(3)}em;--ink:${faint ? (0.62 + r() * 0.15).toFixed(2) : (0.9 + r() * 0.1).toFixed(2)};--b:${heavy ? (0.012 + r() * 0.018).toFixed(3) : '0'}em;--rot:${((r() - 0.5) * 2.4).toFixed(1)}deg`;
          word.append(s);
        }
        n.replaceWith(frag);
      } else if (n.nodeType === 1 && !n.classList.contains('tw') && !n.classList.contains('tw-w') && n.tagName !== 'IMG') walk(n);
    }
  };
  walk(el);
  return [...el.querySelectorAll('.tw')];
}

/** Type el out: letter by letter with a jolt per keystroke and a carriage-return snap at each line break. */
export async function typeOn(el, { speed = 55 } = {}) {
  const keys = ink(el);
  if (reducedMotion()) return;
  keys.forEach((k) => { k.style.visibility = 'hidden'; });
  let line = null;
  for (const k of keys) {
    const ln = k.closest('.ln, .pc__sub > span, .pc__sub span span') || el;
    if (line && ln !== line) {                       // carriage return: the whole carriage snaps back
      el.animate([{ translate: '14px 0' }, { translate: '-3px 0' }, { translate: '0 0' }], { duration: 120, easing: 'steps(3, end)' });
      sfx('key');
      await sleep(150);
    }
    line = ln;
    k.style.visibility = '';
    k.animate([{ transform: 'translateY(-0.12em) scale(1.12)', opacity: 0.4 }, { transform: 'translateY(0.03em) scale(.98)', opacity: 1, offset: 0.6 }, { transform: 'none', opacity: 1 }],
      { duration: 90, easing: 'steps(3, end)' });
    sfx('key');
    await sleep(speed + (Math.random() - 0.5) * 30 + (/[,.]/.test(k.textContent) ? 120 : 0));
  }
}
