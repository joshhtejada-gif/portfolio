// The media player: a generic early-2000s player window (no logos).
// Opening a CD (hero moment): the other CDs dim and push back, the clicked CD flies to the
// middle spinning with a short trail, the window zooms open from a small rectangle, the CD
// drops in and shrinks away, the loading bar fills in 3 chunky steps, the screen switches on
// like an old CRT and the video plays (with sound if the browser allows; otherwise muted with
// a "Sound on" button). Closing reverses it and the CD floats back to its place.
// Videos without a file yet (the samples) play a generated stand-in, marked "sample video".
// It's a real dialog: focus stays inside, Esc closes, focus goes back to the CD.

import { $, $$, esc, reducedMotion, sfx } from './ui.js';
import { posterFor, paintSample, paletteFor, seedFor, labelSample } from './posters.js';
import { zoom, focus, makeDraggable } from './windows.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const secs = (rt) => { const m = /^(\d+):(\d{2})$/.exec(String(rt || '').trim()); return m ? +m[1] * 60 + +m[2] : 60; };
const fmt = (s) => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const FLY = 200; // the flying disc's own size; it's scaled to whatever it needs to be

/* ---------- the flying disc ---------- */
function makeDisc(url) {
  const d = document.createElement('div');
  d.className = 'fly';
  d.style.width = d.style.height = `${FLY}px`;
  d.style.backgroundImage = `url("${url}")`;
  document.body.append(d);
  return d;
}
const place = (p, rot = 0) => `translate(${p.x - FLY / 2}px, ${p.y - FLY / 2}px) scale(${p.size / FLY}) rotate(${rot}deg)`;
function fly(disc, from, to, { dur = 500, spin = 540, ease = 'cubic-bezier(.2,.85,.3,1.18)', trail = true, fade = false } = {}) {
  if (reducedMotion()) { disc.style.transform = place(to); return Promise.resolve(); }
  const kf = [{ transform: place(from, 0), opacity: 1 }, { transform: place(to, spin), opacity: fade ? 0 : 1 }];
  const runs = [disc.animate(kf, { duration: dur, easing: ease, fill: 'forwards' }).finished];
  if (trail) {
    [0.35, 0.2, 0.1].forEach((o, i) => {
      const g = disc.cloneNode();
      g.classList.add('fly--ghost');
      g.style.opacity = String(o);
      document.body.append(g);
      g.animate(kf.map((k) => ({ ...k, opacity: o })), { duration: dur, easing: ease, delay: (i + 1) * 35, fill: 'both' }).finished.then(() => g.remove(), () => g.remove());
    });
  }
  return runs[0];
}
const centerOf = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2, size: Math.min(r.width, r.height) });

/* ---------- media: a real video, or the generated stand-in ---------- */
const RATIO = { '4:3': [960, 720], '16:9': [960, 540], '9:16': [540, 960], '3:2': [960, 640] };
function sampleMedia(v) {
  const [w, h] = RATIO[v.aspect] || RATIO['4:3'];
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d'), pal = paletteFor(v), seed = seedFor(v), dur = secs(v.runtime);
  let t = 0, playing = false, last = 0, acc = 0, raf = 0, ended = null;
  const draw = () => { paintSample(x, c.width, c.height, 3 + t, pal, seed, 1.2); labelSample(x, c.width, c.height, v.title); };
  const loop = (now) => {
    raf = 0;
    if (!playing) return;
    const dt = Math.min(0.1, (now - (last || now)) / 1000);
    last = now; t += dt; acc += dt;
    if (t >= dur) { t = dur; playing = false; draw(); ended?.(); return; }
    if (acc >= 1 / 24) { acc = 0; draw(); }
    raf = requestAnimationFrame(loop);
  };
  draw();
  return {
    el: c, sample: true, audible: false,
    get currentTime() { return t; }, set currentTime(s) { t = Math.max(0, Math.min(dur, s)); draw(); },
    get duration() { return dur; }, get paused() { return !playing; },
    play() { if (t >= dur) t = 0; playing = true; last = 0; if (!raf) raf = requestAnimationFrame(loop); return Promise.resolve(); },
    pause() { playing = false; }, set muted(m) {}, get muted() { return false; }, set volume(n) {},
    onEnded(fn) { ended = fn; }, destroy() { playing = false; },
  };
}

function videoMedia(v, poster) {
  const el = document.createElement('video');
  el.playsInline = true;
  el.preload = 'auto';
  if (poster) el.poster = poster;
  let hls = null;
  if (/\.m3u8(\?|$)/i.test(v.src) && !el.canPlayType('application/vnd.apple.mpegurl')) {
    import('hls.js').then(({ default: Hls }) => {
      if (!Hls.isSupported()) return;
      hls = new Hls();
      hls.loadSource(v.src);
      hls.attachMedia(el);
    }).catch(() => {});
  } else el.src = v.src;
  return {
    el, sample: false, audible: true,
    get currentTime() { return el.currentTime; }, set currentTime(s) { el.currentTime = s; },
    get duration() { return Number.isFinite(el.duration) ? el.duration : secs(v.runtime); },
    get paused() { return el.paused; },
    play() { return el.play(); }, pause() { el.pause(); },
    set muted(m) { el.muted = m; }, get muted() { return el.muted; }, set volume(n) { el.volume = n; },
    onEnded(fn) { el.addEventListener('ended', fn); },
    destroy() { el.pause(); hls?.destroy(); el.removeAttribute('src'); el.load(); },
  };
}

/* ---------- the player ---------- */
export function initPlayer({ taskbar, busy = () => {} }) {
  const win = $('#player');
  const $p = (s) => $(s, win);
  const screen = $p('[data-mp-screen]'), box = $p('[data-mp-video]'), load = $p('[data-mp-load]');
  const playBtn = $p('[data-mp-play]'), seek = $p('[data-mp-seek]'), time = $p('[data-mp-time]');
  const viz = $p('[data-mp-viz]'), vol = $p('[data-mp-volume]'), muteBtn = $p('[data-mp-mute]'), soundBtn = $p('[data-mp-sound]');
  const vx = viz.getContext('2d');
  makeDraggable(win);

  let cur = null;            // { v, queue, i, from, kind, strip, media }
  let busyFlag = false, raf = 0, bars = new Array(8).fill(1), vizT = 0, volume = 0.8, muted = false;

  const midPoint = () => {
    return { x: innerWidth / 2, y: innerHeight / 2, size: Math.min(220, innerWidth * 0.42) };
  };
  const lock = (on) => document.documentElement.classList.toggle('is-modal', on);
  // tells the character, the music and the vault what the player is doing: { playing, open, audible, x, y (where the player is) }
  const announce = (playing) => {
    const r = win.hidden ? null : win.getBoundingClientRect();
    document.dispatchEvent(new CustomEvent('media:state', { detail: { playing, open: !!cur && !win.hidden, audible: !!cur?.media?.audible, x: r ? r.left + r.width / 2 : innerWidth / 2, y: r ? r.top + r.height / 2 : innerHeight / 2 } }));
  };

  function fillInfo(v) {
    $p('[data-mp-title]').textContent = v.title;
    $p('[data-mp-by]').textContent = [v.artistOrClient, v.type && v.type !== 'Other' ? v.type : v.cluster].filter(Boolean).join(' · ');
    $p('[data-mp-year]').textContent = v.year || '—';
    $p('[data-mp-role]').textContent = v.role || '—';
    $p('[data-mp-gear]').textContent = v.gear || '—';
    $p('[data-mp-desc]').textContent = v.description || '';
    $('#mp-title').textContent = `${v.title} - Media Player`;
    $p('[data-mp-sample]').hidden = !!v.src;
  }

  // the video area is 4:3: 640×480, growing to 960×720 when the screen has room
  function size() {
    if (innerWidth < 700) { win.style.removeProperty('--vw'); return; }
    const h = Math.max(360, Math.min(720, innerHeight - 190, (innerWidth - 300) * 0.75));
    win.style.setProperty('--vw', `${Math.round((h * 4) / 3)}px`);
  }
  addEventListener('resize', size);
  size();

  async function mount(v) {
    cur.media?.destroy();
    box.replaceChildren();
    const poster = await posterFor(v, { width: 960 });
    const m = v.src ? videoMedia(v, poster) : sampleMedia(v);
    m.muted = muted; m.volume = volume;
    m.onEnded(() => { setPlaying(false); });
    box.append(m.el);
    box.style.visibility = 'hidden'; // dark until the CRT switches on
    cur.media = m;
    seek.setAttribute('aria-valuemax', String(Math.round(m.duration)));
    seek.style.setProperty('--p', '0%');
    time.textContent = `0:00 / ${fmt(m.duration)}`;
  }

  function showLoad() {
    load.hidden = false;
    $$('i', load).forEach((c) => c.classList.remove('on'));
  }
  async function loading(fast) {
    busy(fast ? 500 : 900);
    load.hidden = false;
    const chunks = $$('i', load);
    for (const c of chunks) { await sleep(reducedMotion() ? 0 : fast ? 120 : 200); c.classList.add('on'); }
    await sleep(reducedMotion() ? 0 : 120);
    load.hidden = true;
  }

  async function powerOn() {
    box.style.visibility = '';
    if (!reducedMotion()) box.animate([{ transform: 'scaleY(.012)', filter: 'brightness(4)' }, { transform: 'scaleY(.012)', filter: 'brightness(4)', offset: 0.35 }, { transform: 'none', filter: 'none' }], { duration: 300, easing: 'steps(5, end)' });
    await play();
  }

  async function play() {
    const m = cur?.media;
    if (!m) return;
    try { await m.play(); }
    catch {
      // autoplay with sound blocked: play muted and offer sound
      m.muted = true; soundBtn.hidden = false;
      try { await m.play(); } catch { setPlaying(false); return; }
    }
    setPlaying(true);
  }
  function pause() { cur?.media?.pause(); setPlaying(false); }
  function setPlaying(on) {
    win.classList.toggle('is-playing', on);
    playBtn.setAttribute('aria-label', on ? 'Pause' : 'Play');
    playBtn.innerHTML = on ? '<svg viewBox="0 0 16 16"><path d="M4 3h3v10H4zM9 3h3v10H9z"/></svg>' : '<svg viewBox="0 0 16 16"><path d="M5 3v10l8-5z"/></svg>';
    win.classList.toggle('is-audible', on && !!cur?.media?.audible && !muted && volume > 0);
    announce(on);
    if (on && !raf) raf = requestAnimationFrame(tick);
  }

  /* ---------- UI loop: time, seek bar, visualizer ---------- */
  function tick(now) {
    raf = 0;
    if (!cur?.media || win.hidden) return;
    const m = cur.media, d = m.duration || 1, t = m.currentTime;
    const pct = Math.min(100, (t / d) * 100);
    seek.style.setProperty('--p', `${pct}%`);
    seek.setAttribute('aria-valuenow', String(Math.floor(t)));
    seek.setAttribute('aria-valuetext', `${fmt(t)} of ${fmt(d)}`);
    const txt = `${fmt(t)} / ${fmt(d)}`;
    if (time.textContent !== txt) time.textContent = txt;
    if (now - vizT > 83) { vizT = now; drawViz(!m.paused); }
    if (!m.paused || document.activeElement === seek) raf = requestAnimationFrame(tick);
  }
  function drawViz(on) {
    const W = viz.width, H = viz.height;
    vx.fillStyle = '#000'; vx.fillRect(0, 0, W, H);
    bars = bars.map((b) => (on ? Math.max(1, Math.min(H, b * 0.45 + Math.random() * H * 0.75)) : Math.max(1, b * 0.5)));
    bars.forEach((b, i) => {
      for (let y = 0; y < b; y += 2) {
        vx.fillStyle = y > H * 0.75 ? '#ffd84a' : y > H * 0.5 ? '#9dff5a' : '#39ff5a';
        vx.fillRect(1 + i * 6, H - 1 - y, 4, 1);
      }
    });
  }

  /* ---------- open / close / swap ---------- */
  async function open(v, { from = null, kind = 'disc', queue = [v], strip = null } = {}) {
    if (busyFlag || !v) return;
    if (cur && !win.hidden) { await swapTo(v, queue); return; }
    if (cur) { // minimized with something else playing: put that one away first
      cur.media?.destroy(); box.replaceChildren(); taskbar?.removeTab('player'); cur.strip?.setPicked(null); announce(false); cur = null;
    }
    busyFlag = true;
    cur = { v, queue, i: Math.max(0, queue.indexOf(v)), from, kind, strip, media: null };
    const url = await posterFor(v, { width: 480 });
    lock(true);
    const mid = midPoint();
    let start = mid;
    if (from) {
      const r = from.getBoundingClientRect();
      start = kind === 'thumb' ? { x: r.left + r.width / 2, y: r.top + r.height / 2, size: r.height * 0.9 } : centerOf(r);
    }
    strip?.setPicked(kind === 'disc' ? from : null);
    const disc = makeDisc(url);
    if (kind === 'thumb' && from && !reducedMotion()) {
      // a little CD slides out of the thumbnail first
      const out = { ...start, x: start.x + start.size * 0.45 };
      await fly(disc, start, out, { dur: 200, spin: 90, ease: 'linear', trail: false });
      start = out;
    }
    await fly(disc, start, mid, { dur: 500, spin: 600 });

    fillInfo(v);
    await mount(v);
    showLoad();
    win.classList.add('is-opening');
    win.hidden = false;
    const wr = win.getBoundingClientRect();
    await zoom({ left: mid.x - 50, top: mid.y - 30, width: 100, height: 60 }, wr);
    win.classList.remove('is-opening');
    focus(win);
    const sr = screen.getBoundingClientRect();
    await fly(disc, mid, { ...centerOf(sr), size: 30 }, { dur: 320, spin: 200, ease: 'cubic-bezier(.5,0,.9,.5)', trail: false, fade: true });
    disc.remove();
    playBtn.focus({ preventScroll: true });
    await loading(false);
    busyFlag = false;
    await powerOn();
  }

  async function swapTo(v, queue = cur.queue) {
    if (busyFlag) return;
    busyFlag = true;
    pause();
    cur.v = v; cur.queue = queue; cur.i = Math.max(0, queue.indexOf(v));
    if (cur.kind === 'disc' && cur.strip) { const el = cur.strip.elFor(v); if (el) { cur.from = el; cur.strip.setPicked(el); } }
    const sr = screen.getBoundingClientRect();
    const disc = makeDisc(await posterFor(v, { width: 480 }));
    const c = centerOf(sr);
    fillInfo(v);
    box.style.visibility = 'hidden';
    showLoad();
    await fly(disc, { ...c, y: sr.top - 40, size: 90 }, { ...c, size: 26 }, { dur: 300, spin: 360, ease: 'cubic-bezier(.5,0,.9,.5)', trail: false, fade: true });
    disc.remove();
    await mount(v);
    await loading(true);
    busyFlag = false;
    await powerOn();
  }
  const skip = (n) => { if (!cur || cur.queue.length < 2) return; const i = (cur.i + n + cur.queue.length) % cur.queue.length; swapTo(cur.queue[i]); };

  async function close() {
    if (!cur || busyFlag) return;
    busyFlag = true;
    sfx('close');
    pause();
    soundBtn.hidden = true;
    const mid = midPoint();
    const wasHidden = win.hidden;
    const wr = win.getBoundingClientRect();
    win.hidden = true;
    taskbar?.removeTab('player');
    if (!wasHidden) await zoom(wr, { left: mid.x - 50, top: mid.y - 30, width: 100, height: 60 });
    cur.media?.destroy();
    box.replaceChildren();
    // the CD floats back to its place
    const back = cur.from && document.contains(cur.from) ? cur.from.getBoundingClientRect() : null;
    const disc = makeDisc(await posterFor(cur.v, { width: 480 }));
    if (back && back.width) {
      const to = cur.kind === 'thumb' ? { x: back.left + back.width / 2, y: back.top + back.height / 2, size: back.height * 0.9 } : centerOf(back);
      await fly(disc, mid, to, { dur: 500, spin: -540, ease: 'cubic-bezier(.3,.9,.4,1.12)', fade: cur.kind === 'thumb' });
    } else {
      await fly(disc, mid, { ...mid, size: 10 }, { dur: 260, spin: -200, trail: false, fade: true });
    }
    disc.remove();
    cur.strip?.setPicked(null);
    lock(false);
    const ret = cur.from?.closest?.('button') || cur.from;
    cur = null;
    announce(false);       // open: false → the music comes back, the vault's clips play again
    busyFlag = false;
    ret?.focus?.({ preventScroll: true });
  }

  async function minimize() {
    if (!cur || win.hidden) return;
    const wr = win.getBoundingClientRect();
    win.hidden = true;
    lock(false);
    const tab = taskbar?.addTab({ id: 'player', label: `${cur.v.title} - Media Player`, icon: 'cd', onClick: restore });
    await zoom(wr, tab?.getBoundingClientRect());
  }
  async function restore(tab) {
    if (!cur) return;
    lock(true);
    win.hidden = false;
    const wr = win.getBoundingClientRect();
    win.classList.add('is-opening');
    await zoom(tab.getBoundingClientRect(), wr);
    win.classList.remove('is-opening');
    taskbar?.removeTab('player');
    focus(win);
    playBtn.focus({ preventScroll: true });
    if (!cur.media?.paused) raf ||= requestAnimationFrame(tick);
  }
  async function maximize() {
    const from = win.getBoundingClientRect();
    win.classList.toggle('is-max');
    await zoom(from, win.getBoundingClientRect(), { dur: 200 });
  }

  /* ---------- controls ---------- */
  playBtn.addEventListener('click', () => (cur?.media?.paused ? play() : pause()));
  $p('[data-mp-stop]').addEventListener('click', () => { if (!cur?.media) return; pause(); cur.media.currentTime = 0; raf ||= requestAnimationFrame(tick); });
  $p('[data-mp-prev]').addEventListener('click', () => skip(-1));
  $p('[data-mp-next]').addEventListener('click', () => skip(1));
  $p('[data-mp-close]').addEventListener('click', close);
  $p('[data-mp-max]').addEventListener('click', maximize);
  $p('[data-mp-full]').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else (screen.requestFullscreen || screen.webkitRequestFullscreen)?.call(screen);
  });
  soundBtn.addEventListener('click', () => { muted = false; if (cur?.media) cur.media.muted = false; soundBtn.hidden = true; win.classList.toggle('is-audible', !cur?.media?.paused && volume > 0); });
  const showVol = () => {
    vol.style.setProperty('--v', `${(muted ? 0 : volume) * 100}%`);
    muteBtn.setAttribute('aria-pressed', String(muted));
    muteBtn.setAttribute('aria-label', muted ? 'Unmute' : 'Mute');
    win.classList.toggle('is-muted', muted);
  };
  vol.addEventListener('input', () => { volume = +vol.value; muted = volume === 0; if (cur?.media) { cur.media.volume = volume; cur.media.muted = muted; } showVol(); });
  muteBtn.addEventListener('click', () => { muted = !muted; if (cur?.media) cur.media.muted = muted; showVol(); win.classList.toggle('is-audible', !muted && !cur?.media?.paused && !!cur?.media?.audible); });
  showVol();

  // seek: click or drag the bar; arrow keys jump 5 s
  const seekTo = (clientX) => {
    if (!cur?.media) return;
    const r = seek.getBoundingClientRect();
    cur.media.currentTime = Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * cur.media.duration;
    raf ||= requestAnimationFrame(tick);
  };
  seek.addEventListener('pointerdown', (e) => { seek.setPointerCapture(e.pointerId); seekTo(e.clientX); seek.dataset.drag = '1'; });
  seek.addEventListener('pointermove', (e) => { if (seek.dataset.drag) seekTo(e.clientX); });
  seek.addEventListener('pointerup', () => { delete seek.dataset.drag; });
  seek.addEventListener('keydown', (e) => {
    if (!cur?.media) return;
    const m = cur.media, step = { ArrowLeft: -5, ArrowRight: 5, PageDown: -30, PageUp: 30 }[e.key];
    if (step) { e.preventDefault(); m.currentTime = m.currentTime + step; }
    else if (e.key === 'Home') { e.preventDefault(); m.currentTime = 0; }
    else if (e.key === 'End') { e.preventDefault(); m.currentTime = m.duration; }
    raf ||= requestAnimationFrame(tick);
  });

  // a real dialog: Esc closes, Space plays/pauses, Tab stays inside
  win.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key === ' ' && !e.target.closest('button, input, [role="slider"]')) { e.preventDefault(); playBtn.click(); return; }
    if (e.key !== 'Tab') return;
    const items = $$('button:not([hidden]), input, [tabindex="0"]', win).filter((el) => el.offsetParent !== null);
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  return { open, close, isOpen: () => !!cur };
}
