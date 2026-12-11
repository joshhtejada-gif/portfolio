// The floating 3D desktop files: which ones sit on each page, where, and their HTML side:
// a label in a clean system font under each one plus an invisible hit area over it, so they
// work with the mouse, the keyboard and screen readers. Positions are in screen terms
// (nx, ny from -1 to 1, depth = distance from the camera) so they hug the home computer at any
// screen size; `mobile` gives a phone position. front: drawn in front of the page's HTML.

import { esc } from './ui.js';

export const FILES = {
  home: [
    { id: 'lookbook', label: 'lookbook.zip', icon: 'zip', page: 'lookbook', nx: -0.66, ny: 0.56, depth: 8.6, front: true, size: 0.85, mobile: [-0.62, -0.06, 9] },
    { id: 'about', label: 'about_me.txt', icon: 'notepad', page: 'about', nx: 0.67, ny: 0.34, depth: 8.8, front: true, size: 0.82, mobile: [0.62, -0.06, 9] },
    { id: 'vault', label: 'vault.zip', icon: 'vaultzip', page: 'vault', nx: -0.84, ny: 0.16, depth: 10, front: true, size: 0.9, mobile: [-0.62, -0.78, 9] },
    { id: 'contact', label: 'contact.exe', icon: 'exe', page: 'contact', nx: 0.76, ny: -0.58, depth: 8, front: true, size: 0.85, mobile: [0.62, -0.78, 8.5] },
    { id: 'drive', decor: true, label: 'drive (D:)', icon: 'cddrive', nx: -0.9, ny: 0.72, depth: 14, size: 1.15 },
    { id: 'camera', decor: true, label: 'camera.png', icon: 'camera', nx: 0.9, ny: 0.74, depth: 13, size: 1.05 },
    { id: 'bin', decor: true, label: 'recycle bin', icon: 'bin', nx: -0.9, ny: -0.74, depth: 7.5, front: true, size: 0.75 },
    { id: 'crt', decor: true, label: 'my computer', icon: 'crt', nx: 0.9, ny: 0.02, depth: 12.5, size: 1.1 },
    { id: 'music', action: 'music', label: 'endurance.wav', icon: 'musiccd', nx: 0.54, ny: 0.84, depth: 17, size: 1.05, phone: false },   // on phones the header's music button does this
  ],
  lookbook: [
    { id: 'lb-crt', decor: true, label: 'my computer', icon: 'crt', nx: -0.8, ny: 0.5, depth: 11, size: 1.4 },
    { id: 'lb-music', action: 'music', decor: true, label: 'endurance.wav', icon: 'musiccd', nx: 0.84, ny: -0.58, depth: 8.5, front: true, size: 0.8 },
  ],
  about: [
    { id: 'ab-camera', decor: true, label: 'camera.png', icon: 'camera', nx: 0.12, ny: 0.78, depth: 14, size: 1.3 },
    { id: 'ab-drive', decor: true, label: 'drive (D:)', icon: 'cddrive', nx: -0.88, ny: -0.6, depth: 8.5, front: true, size: 0.8 },
  ],
  vault: [],   // nothing floats over the vault's wall of clips
  contact: [
    { id: 'ig', label: 'instagram · @lanesw1tch1n', icon: 'camera', href: 'ig', nx: -0.68, ny: 0.48, depth: 8.5, front: true, size: 0.9, mobile: [-0.55, 0.6, 9] },
    { id: 'tt', label: 'tiktok · @joshhtejada', icon: 'musiccd', href: 'tt', nx: 0.7, ny: 0.5, depth: 9, front: true, size: 0.9, mobile: [0.55, 0.6, 9] },
    { id: 'mail', label: 'email · joshhtejada@gmail.com', icon: 'mail', href: 'mail', nx: 0.64, ny: -0.62, depth: 8, front: true, size: 0.85, mobile: [0.5, -0.62, 8.5] },
    { id: 'ct-crt', decor: true, label: 'my computer', icon: 'crt', nx: -0.9, ny: -0.7, depth: 12, size: 1.2 },
  ],
};

/** Labels + hit areas for the current page's files, kept on top of the 3D icons each frame. */
export function initFiles(scene, { site, onOpen }) {
  const box = document.querySelector('[data-files]');
  let els = [];
  const links = {
    ig: site.socials?.instagram,
    tt: site.socials?.tiktok,
    mail: site.contact?.email ? `mailto:${site.contact.email}` : '',
  };

  function show(page) {
    const narrow = innerWidth / innerHeight < 0.8;
    const defs = (FILES[page] || []).filter((d) => !narrow || d.mobile || (d.phone !== false && !d.decor));
    scene.setFiles(defs);
    box.innerHTML = defs.map((d) => {
      const label = `<span class="file3d__label">${esc(d.label)}</span>`;
      if (d.page) return `<a class="file3d" href="#${d.page}" data-id="${d.id}" data-page="${d.page}" aria-label="Open ${esc(d.label)}">${label}</a>`;
      if (d.action === 'music') return `<button class="file3d" type="button" data-id="${d.id}" data-action="music" aria-label="${esc(d.label)}: play or stop the background music">${label}</button>`;
      if (d.href && links[d.href]) return `<a class="file3d" href="${esc(links[d.href])}" data-id="${d.id}"${d.href === 'mail' ? '' : ' target="_blank" rel="noopener"'}>${label}</a>`;
      return `<button class="file3d" type="button" data-id="${d.id}" tabindex="-1" aria-hidden="true">${label}</button>`;
    }).join('');
    els = [...box.children].map((el) => ({ el, id: el.dataset.id }));
    place();
  }

  function place() {
    for (const { el, id } of els) {
      const s = scene.screenOf(id);
      if (!s) continue;
      const size = Math.round(s.size * 0.9);
      el.style.width = el.style.height = `${size}px`;
      el.style.transform = `translate(${Math.round(s.x - size / 2)}px, ${Math.round(s.y - size / 2)}px)`;
      el.classList.toggle('is-front', s.front);
    }
  }
  scene.onFrame(place);

  const hit = (e) => e.target.closest('.file3d');
  box.addEventListener('pointerover', (e) => { const f = hit(e); if (f) scene.hover(f.dataset.id, true); });
  box.addEventListener('pointerout', (e) => { const f = hit(e); if (f && !f.contains(e.relatedTarget)) scene.hover(f.dataset.id, false); });
  box.addEventListener('focusin', (e) => { const f = hit(e); if (f) scene.hover(f.dataset.id, true); });
  box.addEventListener('focusout', (e) => { const f = hit(e); if (f) scene.hover(f.dataset.id, false); });
  box.addEventListener('click', (e) => {
    const f = hit(e);
    if (!f) return;
    scene.select(f.dataset.id);
    f.classList.add('is-sel');
    setTimeout(() => f.classList.remove('is-sel'), 200);
    if (f.dataset.page) { e.preventDefault(); onOpen(f.dataset.page, f.dataset.id); }
    if (f.dataset.action === 'music') document.dispatchEvent(new CustomEvent('music:toggle'));
  });

  return { show };
}
