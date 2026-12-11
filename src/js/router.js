// Pages and the moves between them. Home is the desktop; each floating file opens a page:
// the file gets a 2-frame "selected" tint, flies at the camera until it fills the screen,
// a quick CRT flicker (500 ms) swaps the page, and the new one draws itself in. Going back
// reverses it: the flicker, then the file flies from the camera back to its spot.
// Pages live in the URL hash (#lookbook, #about…) so back/forward and links work.

import { $, $$, reducedMotion, sleep, sfx } from './ui.js';

export const PAGES = ['home', 'lookbook', 'about', 'vault', 'contact'];
const NUM = { home: '00', lookbook: '01', about: '02', vault: '03', contact: '04' };
const FILE_OF = { lookbook: 'lookbook', about: 'about', vault: 'vault', contact: 'contact' };

export function initRouter({ scene, files, site, enter }) {
  const head = $('.tpl-head');
  const flick = $('.flick'), line = $('.flick__line');
  let current = null, busy = false, pending = null;
  const pageEl = (p) => $(`.page[data-page="${p}"]`);
  const fromHash = () => { const h = location.hash.slice(1); return PAGES.includes(h) ? h : 'home'; };

  function header(p) {
    const left = $('[data-head-left]', head), right = $('[data-head-right]', head);
    const home = p === 'home';
    $('[data-back]', head).hidden = home;
    $('[data-back-slash]', head).hidden = home;
    const l = home ? (site.name || '').toLowerCase() || 'home' : p;
    const r = `page ${NUM[p]}`;
    if (reducedMotion()) { left.textContent = l; right.textContent = r; return; }
    head.classList.remove('is-drawing'); void head.offsetWidth; head.classList.add('is-drawing');
    left.textContent = ''; right.textContent = '';
    setTimeout(async () => {                          // the labels type in after the line draws
      for (let i = 1; i <= Math.max(l.length, r.length); i++) {
        left.textContent = l.slice(0, i); right.textContent = r.slice(0, i);
        await sleep(28);
      }
    }, 380);
  }

  function show(p) {
    for (const el of $$('.page')) el.hidden = el.dataset.page !== p;
    files.show(p);
    header(p);
    document.title = p === 'home' ? `${site.name} · ${site.tagline}` : `${p} · ${site.name}`;
    current = p;
    enter(p);
  }

  // the CRT flicker: the picture collapses to a bright line, swaps, and opens back up
  function flicker(mid) {
    sfx('crt');
    if (reducedMotion()) { mid(); return Promise.resolve(); }
    const T = 500, ease = 'steps(10, end)';
    flick.animate([{ opacity: 0 }, { opacity: 1, offset: 0.28 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], { duration: T, easing: ease });
    line.animate([
      { opacity: 0.9, transform: 'scale(1, 1)' }, { opacity: 1, transform: 'scale(1, .006)', offset: 0.28 },
      { opacity: 1, transform: 'scale(.3, .006)', offset: 0.45 }, { opacity: 1, transform: 'scale(1, .006)', offset: 0.58 },
      { opacity: 0, transform: 'scale(1, 1)' },
    ], { duration: T, easing: ease });
    return sleep(T * 0.47).then(mid).then(() => sleep(T * 0.53));
  }

  async function go(next, { file, push = true } = {}) {
    if (!PAGES.includes(next)) return;
    if (busy) { pending = { next, file, push }; return; }   // mid-transition: go there as soon as this one lands
    if (next === current) return;
    busy = true;
    try { await travel(next, { file, push }); } catch (e) { console.warn('[router]', e); show(next); } finally { busy = false; }
    if (pending) { const p = pending; pending = null; go(p.next, { file: p.file, push: p.push }); }
  }
  async function travel(next, { file, push }) {
    const prev = current;
    if (push) history.pushState({ page: next }, '', next === 'home' ? location.pathname : `#${next}`);
    const out = pageEl(prev);
    const fileId = file || FILE_OF[next];
    if (prev === 'home' && fileId) {
      scene.select(fileId);
      await sleep(reducedMotion() ? 0 : 110);
      out.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: 'ease-out', fill: 'forwards' });
      await scene.zoomIn(fileId);
    } else {
      await out.animate([{ opacity: 1 }, { opacity: 0 }], { duration: reducedMotion() ? 1 : 200, easing: 'ease-out', fill: 'forwards' }).finished.catch(() => {});
    }
    await flicker(() => { out.getAnimations().forEach((a) => a.cancel()); show(next); });
    if (next === 'home' && FILE_OF[prev]) await scene.zoomOut(FILE_OF[prev]);
  }

  // nav: the computer menu, back links, close buttons, Esc
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-go], [data-back], [data-home]');
    if (!a) return;
    e.preventDefault();
    go(a.dataset.go || 'home');
  });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && current !== 'home' && document.getElementById('player')?.hidden !== false) go('home');
  });
  addEventListener('popstate', () => go(fromHash(), { push: false }));

  show(fromHash());
  return { go, current: () => current };
}
