// Background music: an original piece in the style of early-2000s console menu music (glassy FM bells,
// warm detuned pads, a soft sub bass and a laid-back half-time beat with crisp hats), generated live with
// the Web Audio API. No audio files, no samples, nothing borrowed from a real game.
//
// It starts on the first click/tap/key (browsers don't allow sound before that) unless the visitor turned
// it off last time, fades out while a video plays, and comes back when the player closes.
// The header's "music" button and the endurance.wav file both toggle it.

const KEY = 'jt-music';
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

export function initMusic({ button, label }) {
  let ac = null, out, bus, verb, delayIn, noise, padFilter, playing = false, ducked = false, timer = 0, next = 0, step = 0, lfoT = 0;
  const wanted = () => localStorage.getItem(KEY) !== 'off';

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
    const on = playing || (ducked && wanted());
    document.documentElement.classList.toggle('is-music', playing);
    button.setAttribute('aria-pressed', String(on));
    label.textContent = on ? 'music on' : 'music off';
    button.setAttribute('aria-label', on ? 'Background music is on. Turn it off' : 'Background music is off. Turn it on');
  }
  function toggle() {
    if (playing || (ducked && wanted())) { localStorage.setItem(KEY, 'off'); stop(); }
    else { localStorage.removeItem(KEY); if (!ducked) start(); else render(); }
  }

  button.addEventListener('click', (e) => { e.stopPropagation(); toggle(); });
  document.addEventListener('music:toggle', toggle);
  // the first real gesture starts it (unless they turned it off before). Touches only count once the finger
  // lifts, so listen for the end of the gesture, and keep listening until the audio is actually running.
  const GESTURES = ['pointerup', 'touchend', 'keydown', 'click'];
  const first = (e) => {
    if (e.target.closest?.('[data-music]')) return;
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
