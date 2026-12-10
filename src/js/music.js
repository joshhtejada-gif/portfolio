// Background music: the beat in media/audio/macabre.mp3, looping quietly behind the site (it streams through
// an <audio> element and fades in/out through a Web Audio gain, so it never starts or stops abruptly).
//
// Sound is OFF by default. The small speaker in the header (and the endurance.wav file) turns on the music
// and the interface sound effects together; the choice is remembered, so a returning visitor who turned it
// on hears it again from their first click. Everything fades out while a video plays, and the beat picks up
// where it left off when the player closes.
//
// Sound effects (all synthesized, all under half a second, rate-limited so they never stack into noise):
// CD hover whir · CD click (tray open → disc drop → tray click → spin-up) · window pop / close swoosh ·
// warning "ding" · soft mouse clicks · Notepad key taps · a quick CRT buzz between pages.

const KEY = 'jt-sound';
const TRACK = 'media/audio/macabre.mp3';
const LEVEL = 0.42;    // how loud the beat sits under everything (0–1)

export function initMusic({ button }) {
  let ac = null, out, noise, musicGain, track = null, playing = false, ducked = false, pauseTimer = 0;
  const wanted = () => localStorage.getItem(KEY) === 'on';

  function build() {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    out = ac.createGain(); out.gain.value = 1;
    const comp = ac.createDynamicsCompressor();   // a gentle safety limiter, so effects + beat never clip
    comp.threshold.value = -6; comp.ratio.value = 2; comp.attack.value = 0.005; comp.release.value = 0.25;
    out.connect(comp).connect(ac.destination);
    track = new Audio(TRACK);
    track.loop = true; track.preload = 'auto';
    musicGain = ac.createGain(); musicGain.gain.value = 0;
    ac.createMediaElementSource(track).connect(musicGain).connect(out);
    noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const nd = noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  }

  async function start() {
    if (!ac) build();
    await ac.resume().catch(() => {});
    clearTimeout(pauseTimer);
    try { await track.play(); } catch { render(); return; }   // not allowed yet: the next gesture tries again
    musicGain.gain.cancelScheduledValues(ac.currentTime);
    musicGain.gain.setTargetAtTime(LEVEL, ac.currentTime, 0.5);
    playing = true; render();
  }
  function stop(fade = 0.35) {
    if (!ac) return;
    musicGain.gain.cancelScheduledValues(ac.currentTime);
    musicGain.gain.setTargetAtTime(0, ac.currentTime, fade);
    clearTimeout(pauseTimer);
    pauseTimer = setTimeout(() => { if (!playing) { track.pause(); if (!wanted()) ac.suspend().catch(() => {}); } }, fade * 5000);
    playing = false; render();
  }
  function render() {
    const on = wanted();
    document.documentElement.classList.toggle('is-music', playing);
    button.setAttribute('aria-pressed', String(on));
    button.setAttribute('aria-label', on ? 'Sound is on. Turn off music and sound effects' : 'Sound is off. Turn on music and sound effects');
  }
  function toggle() {
    if (wanted()) { localStorage.setItem(KEY, 'off'); stop(); render(); }
    else { localStorage.setItem(KEY, 'on'); if (!ducked) start(); else render(); }
  }

  /* ---------- sound effects ---------- */
  const lastAt = {}, GAP = { hover: 140, click: 70, key: 28, disc: 400, open: 200, close: 200, ding: 400, crt: 300 };
  let voices = 0;
  function sfx(name) {
    if (!wanted() || ducked || !ac || ac.state !== 'running') return;
    const now = performance.now();
    if (now - (lastAt[name] || 0) < (GAP[name] || 120) || voices > 4) return;
    lastAt[name] = now; voices++; setTimeout(() => { voices--; }, 450);
    const t = ac.currentTime + 0.005, o = ac.createGain();
    o.gain.value = 0.19; o.connect(out);
    const tone = (type, f0, f1, dur, g, at = 0) => {
      const s = ac.createOscillator(), e = ac.createGain();
      s.type = type; s.frequency.setValueAtTime(f0, t + at); if (f1 !== f0) s.frequency.exponentialRampToValueAtTime(f1, t + at + dur);
      e.gain.setValueAtTime(0.0001, t + at); e.gain.exponentialRampToValueAtTime(g, t + at + 0.004); e.gain.exponentialRampToValueAtTime(0.0001, t + at + dur);
      s.connect(e).connect(o); s.start(t + at); s.stop(t + at + dur + 0.02);
    };
    const hiss = (type, f0, f1, q, dur, g, at = 0) => {
      const s = ac.createBufferSource(), bp = ac.createBiquadFilter(), e = ac.createGain();
      s.buffer = noise; bp.type = type; bp.Q.value = q;
      bp.frequency.setValueAtTime(f0, t + at); if (f1 !== f0) bp.frequency.exponentialRampToValueAtTime(f1, t + at + dur);
      e.gain.setValueAtTime(0.0001, t + at); e.gain.exponentialRampToValueAtTime(g, t + at + 0.006); e.gain.exponentialRampToValueAtTime(0.0001, t + at + dur);
      s.connect(bp).connect(e).connect(o); s.start(t + at, Math.random() * 0.5); s.stop(t + at + dur + 0.02);
    };
    if (name === 'hover') { hiss('bandpass', 500, 1500, 3, 0.24, 0.05); tone('sine', 150, 240, 0.22, 0.02); }
    else if (name === 'disc') {
      hiss('bandpass', 320, 260, 2, 0.09, 0.08); tone('square', 95, 90, 0.08, 0.012);                // tray slides out
      tone('sine', 95, 55, 0.07, 0.16, 0.11);                                                          // disc drops in
      hiss('highpass', 3200, 3200, 0.7, 0.018, 0.12, 0.2);                                             // tray clicks shut
      tone('sawtooth', 160, 720, 0.24, 0.022, 0.23); hiss('bandpass', 900, 2400, 4, 0.24, 0.03, 0.23); // spin-up
    }
    else if (name === 'open') { tone('sine', 520, 920, 0.07, 0.07); hiss('highpass', 2500, 2500, 0.7, 0.012, 0.04); }
    else if (name === 'close') { hiss('bandpass', 2600, 420, 1.2, 0.22, 0.06); }
    else if (name === 'ding') { tone('sine', 1046.5, 1046.5, 0.42, 0.07); tone('sine', 1568, 1568, 0.3, 0.035); tone('triangle', 2093, 2093, 0.18, 0.012); }
    else if (name === 'click') { hiss('highpass', 4200, 4200, 0.7, 0.012, 0.07); tone('sine', 1900, 1400, 0.012, 0.02); }
    else if (name === 'key') { hiss('bandpass', 1800 + Math.random() * 1600, 1500, 1.5, 0.02, 0.035); }
    else if (name === 'crt') { tone('sawtooth', 118, 122, 0.26, 0.018); hiss('highpass', 6500, 6500, 0.5, 0.18, 0.012); tone('sine', 7600, 9000, 0.12, 0.004, 0.02); }
  }
  document.addEventListener('sfx', (e) => sfx(e.detail));
  // CD hover whir; clicks on CDs, files, buttons and links
  document.addEventListener('cd:hover', (e) => { if (e.detail?.el) sfx('hover'); });
  addEventListener('click', (e) => {
    if (e.target.closest?.('[data-music]')) return;
    if (e.target.closest?.('.disc')) sfx('disc');
    else if (e.target.closest?.('a, button, .file3d, .vtile, .lb, .clip')) sfx('click');
  }, true);

  button.addEventListener('click', (e) => { e.stopPropagation(); toggle(); });
  document.addEventListener('music:toggle', toggle);
  // the first real gesture starts it (unless they turned it off before). Touches only count once the finger
  // lifts, so listen for the end of the gesture, and keep listening until the audio is actually running.
  const GESTURES = ['pointerup', 'touchend', 'keydown', 'click'];
  const first = (e) => {
    if (!e.isTrusted || e.target.closest?.('[data-music]')) return;
    if (!wanted() || playing || ducked) return;
    start().then(() => { if (playing) GESTURES.forEach((g) => removeEventListener(g, first, true)); });
  };
  GESTURES.forEach((g) => addEventListener(g, first, true));
  // step aside while a video plays
  document.addEventListener('media:state', (e) => {
    const vid = e.detail?.playing && e.detail?.audible !== false;
    if (vid && !ducked) { ducked = true; if (playing) stop(0.25); render(); }
    else if (!e.detail?.open && ducked) { ducked = false; if (wanted()) start(); else render(); }
  });
  render();
  return { toggle, get playing() { return playing; }, get track() { return track; } };
}
