// The sayings: cut-out letters, no boxes. Each has its own entrance the first time its page
// opens, then floats 3–5px on an 8 s loop with a rare glitch flicker (~every 10 s).
//  slam   "do first, perfect later": scale 1.4 → 1 with a 2-frame shake
//  grain  "finish on empty": fades up through grain, letters knocked out of line, then snap
//  stamp  "after all, there is no finish line" (and "endurance is art"): lines stamp in 100 ms apart
//  words  "if you never hit the wall…": word by word, RGB glitch on the last word
//  type   "destiny…": letter by letter

import { esc, reducedMotion, sleep } from './ui.js';

const rand = (a, b) => a + Math.random() * (b - a);
const LINES = {   // where each quote breaks
  'do first, perfect later': ['do first,', 'perfect later'],
  'after all, there is no finish line': ['after all,', 'there is', 'no finish line'],
  'finish on empty': ['finish on empty'],
  "if you never hit the wall, you'll never find out what's on the other side": ['if you never hit the wall,', "you'll never find out", "what's on the other side."],
  'destiny can be changed only in the present': ['destiny can be', 'changed only in', 'the present'],
  'endurance is art': ['endurance', 'is art'],
};

function render(el, q) {
  const lines = LINES[q.text.toLowerCase()] || [esc(q.text)];
  el.setAttribute('aria-label', q.text + (q.credit ? `, ${q.credit}` : ''));
  el.innerHTML = lines.map((l, i) => `<span class="ln${i === 0 ? ' ln--first' : ''}${i === lines.length - 1 ? ' ln--last' : ''}" aria-hidden="true">${esc(l)}</span>`).join('') +
    (q.credit ? `<span class="q__credit" aria-hidden="true">${esc(q.credit)}</span>` : '');
}

function split(el, unit) {
  const walk = (node) => {
    for (const n of [...node.childNodes]) {
      if (n.nodeType === 3) {
        const parts = unit === 'w' ? n.data.split(/(\s+)/) : [...n.data];
        const frag = document.createDocumentFragment();
        for (const p of parts) {
          if (!p) continue;
          if (/^\s+$/.test(p)) { frag.append(p); continue; }
          const s = document.createElement('span');
          s.className = unit; s.textContent = p; frag.append(s);
        }
        n.replaceWith(frag);
      } else if (n.nodeType === 1 && !n.classList.contains(unit) && !n.classList.contains('q__credit')) walk(n);
    }
  };
  walk(el);
  return [...el.querySelectorAll(`.${unit}`)];
}

let grain = '';
function grainURL() {
  if (grain) return grain;
  const N = 160, c = document.createElement('canvas');
  c.width = c.height = N;
  const x = c.getContext('2d'), d = x.createImageData(N, N);
  for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
  x.putImageData(d, 0, 0);
  return (grain = c.toDataURL('image/png'));
}

const FX = {
  async slam(el) {
    el.animate([{ scale: '1.4', opacity: 0 }, { scale: '.97', opacity: 1, offset: 0.7 }, { scale: '1', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.2,.8,.3,1.2)', fill: 'backwards' });
    await sleep(190);
    el.closest('.page')?.animate([{ translate: '8px -6px' }, { translate: '-7px 5px' }, { translate: '0 0' }], { duration: 110, easing: 'steps(3, end)' });
  },
  async grain(el) {
    const ch = split(el, 'ch');
    ch.forEach((c) => { c.style.translate = `${rand(-10, 10).toFixed(0)}px ${rand(-8, 8).toFixed(0)}px`; c.style.rotate = `${rand(-5, 5).toFixed(1)}deg`; });
    el.style.cssText += `;background:url(${grainURL()}) 0 0/160px, #6ccbe6;-webkit-background-clip:text;background-clip:text;color:transparent;text-shadow:none`;
    await el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 700, easing: 'steps(7, end)', fill: 'backwards' }).finished;
    ch.forEach((c) => { c.style.translate = ''; c.style.rotate = ''; });   // snap into place
    await sleep(160);
    el.style.background = el.style.color = el.style.textShadow = ''; el.style.removeProperty('-webkit-background-clip'); el.style.removeProperty('background-clip');
  },
  async stamp(el) {
    const lines = [...el.querySelectorAll('.ln')];
    lines.forEach((l, i) => {
      const tilt = i % 2 ? 6 : -6;
      l.animate([{ transform: `scale(1.8) rotate(${tilt}deg)`, opacity: 0 }, { transform: `scale(.95) rotate(${tilt / 6}deg)`, opacity: 1, offset: 0.7 }, { transform: 'none', opacity: 1 }], { duration: 200, delay: i * 100, easing: 'steps(3, end)', fill: 'backwards' });
    });
    await sleep(lines.length * 100 + 220);
  },
  async words(el) {
    const ws = split(el, 'w');
    ws.forEach((w) => { w.style.visibility = 'hidden'; });
    for (const w of ws) { w.style.visibility = ''; await sleep(rand(70, 120)); }
    const lastW = ws[ws.length - 1];
    for (let i = 0; i < 3; i++) { lastW.classList.toggle('is-glitch'); await sleep(60); }
    lastW.classList.remove('is-glitch');
  },
  async type(el) {
    const ch = split(el, 'ch');
    ch.forEach((c) => { c.style.visibility = 'hidden'; });
    const credit = el.querySelector('.q__credit');
    if (credit) credit.style.visibility = 'hidden';
    for (const c of ch) { c.style.visibility = ''; await sleep(c.textContent === ',' ? 160 : rand(40, 75)); }
    if (credit) { await sleep(250); credit.style.visibility = ''; }
  },
};

export function initQuotes(site) {
  const qs = site.quotes || [];
  const done = new WeakSet();
  for (const el of document.querySelectorAll('[data-quote]')) {
    const q = qs[+el.dataset.quote];
    if (q) render(el, q); else el.remove();
  }
  const flickerLoop = (el) => setTimeout(() => {
    if (!document.hidden && el.offsetParent && !reducedMotion()) { el.classList.remove('is-flicker'); void el.offsetWidth; el.classList.add('is-flicker'); setTimeout(() => el.classList.remove('is-flicker'), 320); }
    flickerLoop(el);
  }, rand(8000, 13000));

  /** Play the entrances of the quotes on this page (once each). */
  return async function enter(page) {
    const els = [...page.querySelectorAll('[data-quote]')].filter((el) => !done.has(el));
    for (const el of els) {
      done.add(el);
      if (reducedMotion()) { el.classList.add('is-settled'); continue; }
      el.style.visibility = 'hidden';
      setTimeout(async () => {
        el.style.visibility = '';
        await FX[el.dataset.fx]?.(el);
        el.style.animationDelay = `-${rand(0, 8).toFixed(2)}s`;
        el.classList.add('is-settled');
        flickerLoop(el);
      }, 650);
    }
  };
}
