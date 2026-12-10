// What happens inside each page: the home computer's screen (runners, name, captions, a slight tilt
// toward the mouse), the inner pages' blurred background still, the lookbook's 3D drift (lookbook.js),
// the vault's unlock + wall (vault.js), the About collage (Notepad, film stills, sticky notes, gear),
// and the Contact warning (with the cancel button that dodges once). enter(page) runs each page's entrance.

import { $, $$, esc, reducedMotion, rng, sleep } from './ui.js';
import { posterFor } from './posters.js';
import { cursors } from './pixelart.js';
import { open as openWin, focus as focusWin, makeDraggable } from './windows.js';
import { typewrite } from './typing.js';
import { initQuotes } from './quotes.js';
import { mountScreenRunners } from './runners.js';
import { onTick } from './ticker.js';
import { initLookbook } from './lookbook.js';
import { initVault } from './vault.js';

function clipHTML({ id, x, y, w, r, ratio = '4:3', label, tag }) {
  return `<button type="button" class="clip${ratio === '3:2' ? ' clip--32' : ''}" style="left:${x};top:${y};--w:${w}px;--r:${r}deg" data-id="${esc(id || '')}" aria-label="${esc(label || 'frame')}">
    <img alt="" decoding="async">${tag ? `<span class="sample-tag">${esc(tag)}</span>` : ''}${label ? `<span class="clip__label">${esc(label)}</span>` : ''}
  </button>`;
}

export function initPages({ site, videos, frames }, { player, cds }) {
  /* ---------- home: the computer ---------- */
  $('[data-cursor-img]').src = cursors().arrowImg;
  const [role, place] = String(site.tagline || '').split(/\s+[—–-]\s+/);
  $('[data-role]').innerHTML = (role || '').split('/').map((w) => `<span style="display:block">${esc(w.trim())}</span>`).join('');
  $('[data-place]').textContent = place ? place.replace(/\//g, ' / ').replace(/\s+/g, ' ').trim() : '';
  // the name's photocopy grain shimmers: a new noise seed every stop-motion frame
  const xerox = document.querySelectorAll('#xerox feTurbulence');
  onTick((k) => { if (!reducedMotion() && !$('.page--home').hidden) { xerox[0].setAttribute('seed', String(k % 9 + 1)); if (k % 3 === 0) xerox[1].setAttribute('seed', String((k / 3) % 7 + 1)); } });
  mountScreenRunners($('[data-runners="pc"]'));
  const tilt = $('.pc__tilt');
  addEventListener('pointermove', (e) => {
    if (reducedMotion() || innerWidth < 700) return;
    const x = e.clientX / innerWidth - 0.5, y = e.clientY / innerHeight - 0.5;
    tilt.style.setProperty('--ry', `${(-5 + x * 8).toFixed(2)}deg`);
    tilt.style.setProperty('--rx', `${(3 - y * 5).toFixed(2)}deg`);
  }, { passive: true });

  // inner pages: a big, softly blurred still behind the collage
  $$('[data-bg]').forEach((el, i) => {
    const v = videos[(i * 3 + 2) % Math.max(1, videos.length)];
    if (v) posterFor(v, { width: 640 }).then((u) => { el.style.backgroundImage = `url("${u}")`; });
  });

  const playFrom = (box, queue) => box.addEventListener('click', (e) => {
    const b = e.target.closest('.clip[data-id]');
    const v = b && videos.find((x) => x.id === b.dataset.id);
    if (v) player.open(v, { from: b, kind: 'thumb', queue });
  });
  const fill = (box, items) => box.querySelectorAll('.clip').forEach((el, i) => {
    const it = items[i];
    if (!it) return;
    const img = el.querySelector('img');
    // bonus frames are stills (image); videos show their freeze frame (src is the video file itself)
    if (it.image) img.src = it.image; else posterFor(it, { width: 640 }).then((u) => { img.src = u; });
  });

  /* ---------- lookbook + vault ---------- */
  const lookbook = initLookbook($('[data-lookbook]'), { videos, frames, player });
  const vault = initVault($('.page--vault'), { videos, player });

  /* ---------- about ---------- */
  const a = site.about || {};
  const pad = $('.about__pad');
  makeDraggable(pad);
  $('[data-about-full]').textContent = a.text || '';
  $('[data-about-gear]').innerHTML = `<b style="display:block;font-weight:500;letter-spacing:.08em;text-transform:uppercase;font-size:10px;opacity:.75;margin-bottom:3px">gear</b>${esc(a.gear || '')}`;
  const photos = $('[data-about-photos]');
  // photos of you shooting go first (site.json → about.photos); until then, three stills from your films
  const shots = (a.photos || []).filter(Boolean).map((src, i) => ({ src, cap: a.photoCaptions?.[i] || '' }));
  const pool = frames.filter((f) => f.image && f.video);
  for (let i = 0; shots.length < 3 && i < pool.length; i += Math.max(1, Math.floor(pool.length / 3))) shots.push({ src: pool[i].image, cap: `[ ${pool[i].caption} ]`, video: pool[i].video });
  // [left, top, width, tilt, caption dx, caption dy]
  const PH = [['52vw', '27svh', 280, 6, 150, 200], ['67vw', '47svh', 290, -5, 20, 226], ['4vw', '65svh', 210, -9, 120, -34]];
  photos.innerHTML = shots.slice(0, 3).map((ph, i) => {
    const [x, y, w, r, cx, cy] = PH[i];
    return clipHTML({ id: ph.video || '', x, y, w, r }) + (ph.cap ? `<p class="tbox" style="left:calc(${x} + ${cx}px);top:calc(${y} + ${cy}px);max-width:200px">${esc(ph.cap)}</p>` : '');
  }).join('');
  photos.querySelectorAll('.clip').forEach((el, i) => { el.querySelector('img').src = shots[i].src; if (!el.dataset.id) el.tabIndex = -1; });
  playFrom(photos, videos);
  const STICKY = [['#fff27a', '1vw', '12svh', -6], ['#ffb3c7', '43vw', '73svh', 5], ['#a9e4ff', '40vw', '4svh', 4], ['#b8f5a6', '2vw', '46svh', -3]];
  $('[data-stickies]').innerHTML = (a.stickies || []).map((t, i) => {
    const [c, x, y, r] = STICKY[i % STICKY.length];
    return `<p class="sticky" style="--c:${c};left:${x};top:${y};--r:${r}deg">${esc(t)}</p>`;
  }).join('');
  let typed = false;

  /* ---------- contact ---------- */
  const email = site.contact?.email || '';
  $('[data-email-link]').href = email ? `mailto:${email}` : '#';
  const warn = $('.win--warn');
  makeDraggable(warn);
  const cancel = $('[data-cancel]');
  let dodged = false;
  cancel.addEventListener('pointerenter', (e) => {
    if (dodged || e.pointerType !== 'mouse' || reducedMotion()) return;
    dodged = true;   // it only dodges once
    cancel.style.translate = '112px 0';   // hops sideways along the button row
  });
  cancel.addEventListener('click', () => document.querySelector('[data-back]')?.click());

  /* ---------- quotes ---------- */
  const enterQuotes = initQuotes(site);

  /* ---------- page entrances ---------- */
  async function enter(page) {
    const el = $(`.page[data-page="${page}"]`);
    document.documentElement.dataset.page = page;
    if (page === 'home') cds?.run();
    if (page === 'lookbook') lookbook.start(); else lookbook.stop();
    if (page === 'vault') vault.enter(); else vault.leave();
    // windows on other pages close again, so they zoom open next time
    $$('.page[hidden] .win').forEach((w) => { w.classList.remove('is-open', 'is-active'); w.classList.add('is-closed'); });
    const calm = reducedMotion();
    // collage frames drop in, slightly rotated, and settle
    $$('.clip', el).forEach((c, i) => c.animate([{ scale: '1.05', translate: '0 -16px', opacity: 0 }, { scale: '1', translate: '0 0', opacity: 1 }], { duration: calm ? 1 : 220, delay: calm ? 0 : 420 + i * 80, easing: 'cubic-bezier(.3,1.4,.55,1)', fill: 'backwards' }));
    $$('.tbox', el).forEach((t, i) => t.animate([{ opacity: 0 }, { opacity: 1 }], { duration: calm ? 1 : 160, delay: calm ? 0 : 520 + i * 70, easing: 'steps(3, end)', fill: 'backwards' }));
    $$('.sticky', el).forEach((s, i) => s.animate([{ transform: 'perspective(500px) rotateX(-85deg)', opacity: 0 }, { transform: 'perspective(500px) rotateX(16deg)', opacity: 1, offset: 0.6 }, { transform: 'none', opacity: 1 }], { duration: calm ? 1 : 520, delay: calm ? 0 : 900 + i * 140, easing: 'steps(6, end)', fill: 'backwards' }));
    enterQuotes(el);
    const wins = $$('.win[data-win]', el);
    if (wins.length) {
      wins.forEach((w) => w.classList.add('is-closed'));
      await sleep(calm ? 0 : 280);
      for (const w of wins) { await openWin(w); focusWin(w); }
    }
    if (page === 'about' && !typed) {
      typed = true;
      const pre = $('[data-about-type]');
      const text = a.text || '';
      const typoAt = text.indexOf('filmmaker') + 4; // types "filmam", backspaces, then "filmmaker"
      await typewrite(pre, text, { speed: 35, typoAt });
    }
  }

  return { enter };
}
