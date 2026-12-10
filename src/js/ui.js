// Small shared helpers.

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));

export const pad = (n) => String(n).padStart(2, '0');

const rmQuery = matchMedia('(prefers-reduced-motion: reduce)');
export const reducedMotion = () => rmQuery.matches;
export const onReducedMotionChange = (fn) => rmQuery.addEventListener('change', () => fn(rmQuery.matches));

/** A clearly marked placeholder (hatched, dashed outline). `label` says what's missing. */
export const ph = (label) => `<span class="ph" title="Placeholder: not filled in yet">[${esc(label)}]</span>`;

/** The value if it's filled in, otherwise a placeholder. Returns HTML. */
export const orPh = (value, label) => {
  const v = typeof value === 'string' ? value.trim() : value;
  return v ? esc(v) : ph(label);
};

/** Read "a.b.c" from an object. */
export const pick = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);

/** Seeded randomness, so a layout keeps its shape between visits. */
export function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Ask for a short sound effect (music.js plays it only when sound is on and no video is playing). */
export const sfx = (name) => document.dispatchEvent(new CustomEvent('sfx', { detail: name }));
