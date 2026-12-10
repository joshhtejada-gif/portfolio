// The vault: a pixel padlock clicks open (3 frames), then the clips spill out and settle into a loose,
// overlapping collage wall that scrolls. Every clip on screen plays by itself (muted, looping); clips that
// scroll away pause, so only what you can see is playing. Click (or Enter) opens one with sound in the player.
//
// The wall shows src/content/tiktoks.json (your TikToks) when it has entries; until then it shows the
// preview loops of your videos.

import { esc, reducedMotion, rng, sleep } from './ui.js';
import { posterFor } from './posters.js';

const LOCK = [   // 16×16 pixel padlock, 3 frames: locked → shackle lifts → open (shackle swung aside)
  ['....######......', '...#......#.....', '..#........#....', '..#........#....', '..#........#....', '..#........#....'],
  ['....######......', '...#......#.....', '..#........#....', '..#........#....', '..#.........#...', '..#.........#...'],
  ['.........######.', '........#......#', '.......#........', '.......#........', '..#.....#.......', '..#.............'],
];
const BODY = ['.#############..', '.#yyyyyyyyyyy#..', '.#yyyyyyyyyyy#..', '.#yyyy###yyyy#..', '.#yyyy###yyyy#..', '.#yyyyy#yyyyy#..', '.#yyyyy#yyyyy#..', '.#yyyyyyyyyyy#..', '.#############..'];
function lockSVG(k) {
  const rows = [...LOCK[k], ...BODY].slice(0, 16);
  let rects = '';
  rows.forEach((row, y) => [...row].forEach((c, x) => {
    if (c === '#') rects += `<rect x="${x}" y="${y}" width="1" height="1" fill="#111"/>`;
    if (c === 'y') rects += `<rect x="${x}" y="${y}" width="1" height="1" fill="${y < 9 ? '#ffd84a' : '#e8b21c'}"/>`;
  }));
  return `<svg viewBox="0 -1 16 17" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
}

export function initVault(page, { videos, player }) {
  const wall = page.querySelector('[data-vault]');
  const lock = page.querySelector('[data-vault-lock]');
  let items = [], built = false, opened = false, io = null;

  async function load() {
    try {
      const r = await fetch('src/content/tiktoks.json', { cache: 'no-cache' });
      if (r.ok) {
        const j = await r.json();
        const tt = (j.videos || []).filter((v) => v.src).map((v, i) => ({
          id: v.id || `tiktok-${i + 1}`, title: v.title || 'tiktok', runtime: v.runtime || '', year: v.year || 2026,
          src: v.src, preview: v.src, poster: v.poster || '', aspect: v.aspect || '9:16', posterTime: 1, cluster: 'tiktok', type: 'TikTok',
          artistOrClient: '', role: '', gear: '', description: '', placeholder: false, link: v.url || '',
        }));
        if (tt.length) return tt;
      }
    } catch { /* no tiktoks yet */ }
    return videos.filter((v) => v.preview || v.src);
  }

  async function build() {
    built = true;
    items = await load();
    const r = rng(77);
    wall.innerHTML = `<div class="vwall">${items.map((v, i) => {
      const [aw, ah] = String(v.aspect).split(':').map(Number);
      const tilt = ((r() - 0.5) * 7).toFixed(1);
      return `<figure class="vtile" style="--r:${tilt}deg;--ar:${aw && ah ? `${aw} / ${ah}` : '4 / 3'};--dx:${Math.round((r() - 0.5) * 24)}px" data-i="${i}">
        <button type="button" class="vtile__btn" aria-label="Play ${esc(v.title)}, ${esc(v.year)}">
          <video muted loop playsinline preload="none" data-src="${esc(v.preview || v.src)}"></video>
        </button>
        <figcaption class="vtile__cap">${esc(v.title)}${v.runtime ? ` · ${esc(v.runtime)}` : ''} · ${esc(v.year)}</figcaption>
      </figure>`;
    }).join('')}</div>`;
    const q = page.querySelector('.q--vault');
    if (q) wall.querySelector('.vwall').append(q);
    wall.querySelectorAll('.vtile').forEach((t, i) => {
      const v = items[i];
      posterFor(v, { width: 480 }).then((u) => { t.querySelector('video').poster = u; }).catch(() => {});
    });
    // only what's on screen plays (and loads)
    io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const vid = e.target.querySelector('video');
        if (e.isIntersecting && opened && !document.documentElement.classList.contains('is-modal')) {
          if (!vid.src) vid.src = vid.dataset.src;
          vid.play().catch(() => {});
        } else vid.pause();
      }
    }, { root: wall, rootMargin: '120px 0px', threshold: 0.2 });
    wall.querySelectorAll('.vtile').forEach((t) => io.observe(t));
    wall.addEventListener('click', (e) => {
      const t = e.target.closest('.vtile');
      if (!t) return;
      player.open(items[+t.dataset.i], { from: t.querySelector('video'), kind: 'thumb', queue: items });
    });
    // pause the wall while the player is open, resume after
    document.addEventListener('media:state', (e) => {
      if (page.hidden) return;
      const vids = wall.querySelectorAll('video');
      if (e.detail?.open) vids.forEach((v) => v.pause());
      else refresh();
    });
  }

  function refresh() {
    if (!io) return;
    const box = wall.getBoundingClientRect();
    wall.querySelectorAll('.vtile').forEach((t) => {
      const r = t.getBoundingClientRect(), vid = t.querySelector('video');
      const seen = r.bottom > box.top - 120 && r.top < box.bottom + 120;
      if (seen && opened) { if (!vid.src) vid.src = vid.dataset.src; vid.play().catch(() => {}); } else vid.pause();
    });
  }

  async function unlock() {
    const calm = reducedMotion();
    const tiles = [...wall.querySelectorAll('.vtile')];
    if (opened || calm) {
      lock.hidden = true; opened = true;
      refresh();
      return;
    }
    lock.hidden = false;
    lock.innerHTML = `<span class="vlock__pad">${lockSVG(0)}</span><span class="vlock__txt">[ vault.zip · unlocking ]</span>`;
    const pad = lock.querySelector('.vlock__pad');
    await sleep(380);
    for (const k of [1, 2]) { pad.innerHTML = lockSVG(k); await sleep(140); }
    lock.querySelector('.vlock__txt').textContent = '[ unlocked ]';
    lock.classList.add('is-open');
    await sleep(260);
    // the clips spill out of the lock and settle into the wall
    const W = innerWidth, H = innerHeight;
    tiles.forEach((t, i) => {
      const r = t.getBoundingClientRect();
      const dx = W / 2 - (r.left + r.width / 2), dy = H * 0.45 - (r.top + r.height / 2);
      t.animate([
        { transform: `translate(${dx}px, ${dy}px) scale(.2) rotate(${(i % 2 ? 1 : -1) * 40}deg)`, opacity: 0 },
        { opacity: 1, offset: 0.3 },
        { transform: 'translate(0, 0) scale(1) rotate(0)', opacity: 1 },
      ], { duration: 620, delay: Math.min(i, 14) * 45, easing: 'cubic-bezier(.3,1.3,.5,1)', fill: 'backwards' });
    });
    opened = true;
    lock.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, delay: 200 });
    setTimeout(() => { lock.hidden = true; }, 520);
    refresh();
  }

  return {
    async enter() { if (!built) await build(); wall.scrollTop = 0; await unlock(); },
    leave() { wall.querySelectorAll('video').forEach((v) => v.pause()); },
  };
}
