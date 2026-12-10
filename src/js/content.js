// Loads src/content/site.json and src/content/videos.json and tidies them up.
// Everything on the site reads from what this returns.

export const TYPES = ['Music video', 'Sport', 'Travel', 'Event', 'Short film', 'Clip', 'BTS', 'Other'];

async function getJSON(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  try {
    return await res.json();
  } catch (e) {
    throw new Error(`${url} is not valid JSON (${e.message}). Check for a missing comma or quote.`);
  }
}

const str = (v) => (v == null ? '' : String(v).trim());

function normalize(v, i) {
  const orientation = str(v.orientation).toLowerCase() === 'vertical' ? 'vertical' : 'horizontal';
  const featured = Number.isInteger(v.featured) && v.featured >= 1 && v.featured <= 5 ? v.featured : null;
  const type = str(v.type) || 'Other';
  if (!TYPES.includes(type)) console.warn(`[content] "${v.id}": type "${type}" is not one of ${TYPES.join(', ')}`);
  return {
    id: str(v.id) || `video-${i + 1}`,
    placeholder: v.placeholder === true,
    title: str(v.title) || 'Untitled',
    type,
    cluster: str(v.cluster || v.category).toLowerCase(), // which vault pile it sits in
    aspect: /^\d+(\.\d+)?:\d+(\.\d+)?$/.test(str(v.aspect)) ? str(v.aspect) : '4:3', // "W:H"; videos are 4:3 unless said otherwise
    year: v.year ?? '',
    runtime: str(v.runtime),
    role: str(v.role),
    gear: str(v.gear),
    artistOrClient: str(v.artistOrClient),
    description: str(v.description),
    orientation,
    featured,
    bside: v.bside === true,
    src: str(v.src),
    preview: str(v.preview),
    poster: str(v.poster),
    posterTime: Number.isFinite(parseFloat(v.posterTime)) ? parseFloat(v.posterTime) : 1.5,
    discArt: str(v.discArt),
    index: i, // order in videos.json; drives catalog numbering
  };
}

function check(videos) {
  const ids = new Set();
  for (const v of videos) {
    if (ids.has(v.id)) console.warn(`[content] duplicate id "${v.id}"`);
    ids.add(v.id);
  }
  const slots = videos.filter((v) => v.featured).map((v) => v.featured);
  const dupes = slots.filter((s, i) => slots.indexOf(s) !== i);
  if (dupes.length) console.warn(`[content] more than one video has featured: ${[...new Set(dupes)].join(', ')}`);
  if (slots.length < 5) console.warn(`[content] only ${slots.length} of 5 Selected Works slots are filled`);
}

export async function loadContent() {
  const [site, raw] = await Promise.all([getJSON('src/content/site.json'), getJSON('src/content/videos.json')]);
  const videos = (raw.videos || []).map(normalize);
  check(videos);
  const featured = videos
    .filter((v) => v.featured)
    .sort((a, b) => a.featured - b.featured || a.index - b.index)
    .slice(0, 5);
  const bsides = videos.filter((v) => v.bside);
  const types = TYPES.filter((t) => videos.some((v) => v.type === t));
  // bonus footage frames for the lookbook (stills)
  const frames = (raw.frames || []).map((f, i) => ({
    id: str(f.id) || `bonus-${i + 1}`, placeholder: f.placeholder === true, title: str(f.title) || `Bonus ${i + 1}`,
    aspect: /^\d+(\.\d+)?:\d+(\.\d+)?$/.test(str(f.aspect)) ? str(f.aspect) : '4:3', image: str(f.image), caption: str(f.caption),
    video: str(f.video), index: videos.length + i,     // video: the id of the film a still comes from (clicking it plays that film)
  }));
  return { site, videos, featured, bsides, types, frames };
}
