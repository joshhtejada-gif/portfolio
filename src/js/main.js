// Boot: cursor first, then the content files, the 3D scene, the media player, the floating
// files, the CDs, the pages and the router, and the character.

import { $$, pick, orPh } from './ui.js';
import { initCursor } from './cursor.js';
import { iconURL } from './pixelart.js';
import { loadContent } from './content.js';
import { initScene } from './scene3d.js';
import { initFiles } from './files.js';
import { initRouter } from './router.js';
import { initCds } from './cds.js';
import { initPages } from './pages.js';
import { initPlayer } from './player.js';
import { initCharacter } from './character.js';
import { initMusic } from './music.js';
import { initPrint } from './print.js';
import { initSkyFx } from './skyfx.js';

const PLACEHOLDERS = { name: 'Your name', tagline: 'One-line description', handle: '@handle' };

function bindText(site) {
  for (const el of $$('[data-bind]')) {
    const path = el.dataset.bind;
    el.innerHTML = orPh(pick(site, path), PLACEHOLDERS[path] || path);
  }
}

function run(name, fn) {
  try { return fn(); } catch (e) { console.error(`[${name}]`, e); return null; }
}

const cursor = run('cursor', initCursor) || { busy() {} };
cursor.busy(8000); // the hourglass while things load
$$('img[data-ico]').forEach((img) => { img.src = iconURL(img.dataset.ico); });

try {
  const content = await loadContent();
  window.__content = content;
  bindText(content.site);
  const scene = run('scene', () => initScene({ back: document.querySelector('.gl--back'), front: document.querySelector('.gl--front') }));
  const player = run('player', () => initPlayer({ busy: cursor.busy })) || { open() {} };
  window.__player = player;
  let router = null;
  const files = run('files', () => initFiles(scene, { site: content.site, onOpen: (page, id) => router?.go(page, { file: id }) }));
  const cds = run('cds', () => initCds(content, { player }));
  const pages = run('pages', () => initPages(content, { player, cds })) || { enter() {} };
  router = run('router', () => initRouter({ scene, files, site: content.site, enter: (p) => pages.enter(p) }));
  window.__router = router;
  window.__guy = run('character', initCharacter);
  window.__music = run('music', () => initMusic({ button: document.querySelector('[data-music]') }));
  run('print', () => initPrint());
  window.__sky = run('sky', () => initSkyFx({ scene }));
  document.documentElement.classList.add('is-ready');
  cursor.busy(500);
} catch (e) {
  console.error(e);
  cursor.busy(0);
  const box = document.querySelector('[data-load-error]');
  box.textContent = location.protocol === 'file:'
    ? 'Open this site through a local server: run "python3 -m http.server 8000" in the portfolio folder, then go to http://localhost:8000.'
    : `Couldn't load the content files. ${e.message}`;
  box.hidden = false;
}
