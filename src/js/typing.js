// Typing like someone at a 2003 keyboard: ~35 ms a character, natural pauses at punctuation
// and line breaks, a blinking block cursor (530 ms), and optionally one typo that gets
// backspaced and fixed. Under reduced motion the text just appears.

import { reducedMotion, sfx } from './ui.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Types `text` into `el` (a <pre>). Returns when done.
 * typoAt: index in `text` where the two next letters get swapped, then corrected.
 */
export async function typewrite(el, text, { speed = 35, typoAt = -1, caret = true } = {}) {
  el.textContent = '';
  const node = document.createTextNode('');
  el.append(node);
  if (caret) {
    const c = document.createElement('span');
    c.className = 'np__caret';
    el.append(c);
  }
  if (reducedMotion()) { node.data = text; return; }
  for (let i = 0; i < text.length; i++) {
    if (i === typoAt && i + 1 < text.length) {
      node.data += text[i + 1];
      await sleep(speed + 20);
      node.data += text[i];
      await sleep(380);                    // notices
      node.data = node.data.slice(0, -2);  // backspace, backspace
      await sleep(90);
    }
    const ch = text[i];
    node.data += ch;
    if (ch.trim()) sfx('key');
    let d = speed + (Math.random() - 0.5) * 18;
    if (',;:'.includes(ch)) d += 140 + Math.random() * 120;
    else if ('.!?'.includes(ch)) d += 260 + Math.random() * 220;
    else if (ch === '\n') d += 160;
    else if (Math.random() < 0.03) d += 180; // the odd hesitation
    await sleep(d);
  }
}

/** Run `fn` the first time `el` is mostly on screen. */
export function whenSeen(el, fn, threshold = 0.45) {
  const io = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    io.disconnect();
    fn();
  }, { threshold });
  io.observe(el);
}
