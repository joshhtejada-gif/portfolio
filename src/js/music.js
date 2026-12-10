// Background music: an original piece in the style of early-2000s console menu music (glassy FM bells,
// warm detuned pads, a soft sub bass and a laid-back half-time beat with crisp hats), generated live with
// the Web Audio API. No audio files, no samples, nothing borrowed from a real game.
//
// Sound is OFF by default. The small speaker in the header (and the endurance.wav file) turns on the music
// and the interface sound effects together; the choice is remembered, so a returning visitor who turned it
// on hears it again from their first click. Everything fades out while a video plays.
//
// Sound effects (all synthesized, all under half a second, rate-limited so they never stack into noise):
// CD hover whir · CD click (tray open → disc drop → tray click → spin-up) · window pop / close swoosh ·
// warning "ding" · soft mouse clicks · Notepad key taps · a quick CRT buzz between pages.

const KEY = 'jt-sound';
const BPM = 84, S16 = 60 / BPM / 4;
// Four chords, two bars each, in D: Gmaj9 → F#m11 → Em9 → A13sus. [bass root, pad voices…]
const CHORDS = [
  [31, 55, 59, 62, 66, 69],
  [30, 54, 57, 61, 64, 71],
  [28, 55, 59, 62, 66, 71],
  [33, 57, 62, 64, 66, 71],
];
const BELL_SCALE = [62, 64, 66, 69, 71, 74, 76, 78, 81, 83];   // D major pentatonic-ish, for the arpeggios
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

function seeded(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }

export function initMusic({ button }) {
  let ac = null, out, bus, verb, delayIn, noise, padFilter, playing = false, ducked = false, timer = 0, next = 0, step = 0, lfoT = 0;
  const wanted = () => localStorage.getItem(KEY) === 'on';

  function build() {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    out = ac.createGain(); out.gain.value = 0;
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -20; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.3;
    const tone = ac.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 9500;
    out.connect(tone).connect(comp).connect(ac.destination);
    bus = ac.createGain(); bus.gain.value = 0.9; bus.connect(out);

    // reverb: a generated 3.4 s stereo tail
    verb = ac.createConvolver();
    const len = Math.floor(ac.sampleRate * 3.4), ir = ac.createBuffer(2, len, ac.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c); let lp = 0;
      for (let i = 0; i < len; i++) { lp += ((Math.random() * 2 - 1) - lp) * 0.35; d[i] = lp * Math.pow(1 - i / len, 2.6); }
    }
    verb.buffer = ir;
    const verbOut = ac.createGain(); verbOut.gain.value = 0.55;
    verb.connect(verbOut).connect(out);

    // ping-pong delay (dotted eighths) for the bells
    delayIn = ac.createGain(); delayIn.gain.value = 0.32;
    const dl = ac.createDelay(1), dr = ac.createDelay(1), fb = ac.createGain(), pl = ac.createStereoPanner(), pr = ac.createStereoPanner();
    dl.delayTime.value = dr.delayTime.value = S16 * 3; fb.gain.value = 0.42; pl.pan.value = -0.7; pr.pan.value = 0.7;
    const dlp = ac.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 3800;
    delayIn.connect(dl); dl.connect(pl).connect(out); dl.connect(dr); dr.connect(pr).connect(out); dr.connect(dlp).connect(fb).connect(dl);
    pl.connect(verb);

    padFilter = ac.createBiquadFilter(); padFilter.type = 'lowpass'; padFilter.frequency.value = 1100; padFilter.Q.value = 0.6;
    padFilter.connect(bus); padFilter.connect(verb);

    noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const nd = noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  }

  /* ---------- voices ---------- */
  function pad(t, notes, dur) {
    for (const m of notes) for (const det of [-7, 6]) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = det + (Math.random() - 0.5) * 4;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.022, t + 1.3);
      g.gain.setValueAtTime(0.022, t + dur - 0.2); g.gain.linearRampToValueAtTime(0, t + dur + 1.6);
      o.connect(g).connect(padFilter); o.start(t); o.stop(t + dur + 1.7);
    }
  }
  function bell(t, m, vel) {
    const f = hz(m), c = ac.createOscillator(), mo = ac.createOscillator(), mg = ac.createGain(), g = ac.createGain(), p = ac.createStereoPanner();
    c.type = 'sine'; mo.type = 'sine'; c.frequency.value = f; mo.frequency.value = f * 3.5;
    mg.gain.setValueAtTime(f * 2.4 * vel, t); mg.gain.exponentialRampToValueAtTime(f * 0.05, t + 0.9);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09 * vel, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    p.pan.value = (Math.random() - 0.5) * 0.8;
    mo.connect(mg).connect(c.frequency); c.connect(g).connect(p); p.connect(bus); p.connect(delayIn); p.connect(verb);
    c.start(t); mo.start(t); c.stop(t + 1.7); mo.stop(t + 1.7);
  }
  function sub(t, m, dur) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'triangle'; o.frequency.value = hz(m + 12);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.2, t + 0.03); g.gain.setTargetAtTime(0, t + dur * 0.8, 0.08);
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260;
    o.connect(lp).connect(g).connect(bus); o.start(t); o.stop(t + dur + 0.5);
  }
  function kick(t) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.13);
    g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
    o.connect(g).connect(bus); o.start(t); o.stop(t + 0.36);
  }
  function hit(t, { f, q = 0.8, type = 'bandpass', gain, dec, verbAmt = 0 }) {
    const s = ac.createBufferSource(), bp = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noise; bp.type = type; bp.frequency.value = f; bp.Q.value = q;
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dec);
    s.connect(bp).connect(g).connect(bus); if (verbAmt) { const v = ac.createGain(); v.gain.value = verbAmt; g.connect(v).connect(verb); }
    s.start(t, Math.random() * 0.5); s.stop(t + dec + 0.02);
  }
  function snare(t) {
    hit(t, { f: 1900, q: 0.7, gain: 0.2, dec: 0.2, verbAmt: 0.5 });
    const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.setValueAtTime(210, t); o.frequency.exponentialRampToValueAtTime(150, t + 0.08);
    g.gain.setValueAtTime(0.09, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    o.connect(g).connect(bus); o.start(t); o.stop(t + 0.14);
  }
  function drop(t) {   // a little "water drop" plink, now and then
    const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.setValueAtTime(hz(86 + Math.floor(Math.random() * 6)), t); o.frequency.exponentialRampToValueAtTime(hz(74), t + 0.09);
    g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.25);
    o.connect(g); g.connect(verb); g.connect(delayIn); o.start(t); o.stop(t + 0.3);
  }

  /* ---------- the arrangement: a 32-bar cycle ---------- */
  function schedule(t, k) {
    const bar = Math.floor(k / 16) % 32, s = k % 16, chord = CHORDS[Math.floor(bar / 2) % 4];
    const drums = bar >= 4 && bar < 28, rnd = seeded(Math.floor(k / 32) * 977 + 13);
    if (s === 0 && bar % 2 === 0) pad(t, chord.slice(1), S16 * 32);
    // bass: 1, the "a" of 2, and a pickup
    if (bar >= 2) {
      if (s === 0) sub(t, chord[0], S16 * 6);
      if (s === 10) sub(t, chord[0], S16 * 3);
      if (s === 14 && bar % 2 === 1) sub(t, chord[0] + 7, S16 * 2);
    }
    // bells: a seeded pattern per two bars, so phrases repeat a little then change
    const pat = [1, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0];
    if (pat[s] && rnd() < (bar < 4 ? 0.55 : 0.85)) {
      const tones = BELL_SCALE.filter((m) => chord.slice(1).some((c) => (m - c) % 12 === 0) || rnd() < 0.25);
      const m = tones[Math.floor(((k * 5 + bar) % 97) / 97 * tones.length)] + (rnd() < 0.2 ? 12 : 0);
      bell(t, m, 0.55 + rnd() * 0.45);
    }
    if (drums) {
      const swing = s % 2 ? S16 * 0.14 : 0;
      if (s === 0 || s === 10 || (s === 7 && bar % 4 === 3)) kick(t);
      if (s === 8) snare(t);
      if (s === 15 && bar % 8 === 7) snare(t + swing);
      hit(t + swing, { f: 8000, type: 'highpass', q: 0.5, gain: s % 4 === 2 ? 0.07 : s % 2 ? 0.025 : 0.045, dec: s % 4 === 2 ? 0.07 : 0.035 });
    }
    if (rnd() < 0.012) drop(t + S16 * rnd());
    // the pad filter breathes slowly
    lfoT += S16;
    padFilter.frequency.setTargetAtTime(950 + 450 * Math.sin(lfoT * 0.35), t, 0.4);
  }

  function loop() {
    while (next < ac.currentTime + 0.14) { schedule(next, step++); next += S16; }
  }

  async function start() {
    if (!ac) build();
    await ac.resume().catch(() => {});
    if (!timer) { next = ac.currentTime + 0.08; timer = setInterval(loop, 25); }
    out.gain.cancelScheduledValues(ac.currentTime);
    out.gain.setTargetAtTime(0.34, ac.currentTime, 0.6);
    playing = true; render();
  }
  function stop(fade = 0.35) {
    if (!ac) return;
    out.gain.cancelScheduledValues(ac.currentTime);
    out.gain.setTargetAtTime(0, ac.currentTime, fade);
    clearInterval(timer); timer = 0;
    setTimeout(() => { if (!timer) ac.suspend().catch(() => {}); }, fade * 5000);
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
    o.gain.value = 0.55; o.connect(out);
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
    start().then(() => { if (ac?.state === 'running') GESTURES.forEach((g) => removeEventListener(g, first, true)); });
  };
  GESTURES.forEach((g) => addEventListener(g, first, true));
  // step aside while a video plays
  document.addEventListener('media:state', (e) => {
    const vid = e.detail?.playing && e.detail?.audible !== false;
    if (vid && !ducked) { ducked = true; if (playing) stop(0.25); render(); }
    else if (!e.detail?.open && ducked) { ducked = false; if (wanted()) start(); else render(); }
  });
  render();
  return { toggle, get playing() { return playing; } };
}
