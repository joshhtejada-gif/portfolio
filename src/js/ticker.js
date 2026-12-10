// One shared stop-motion clock: the screen runners and the name's grain step on the same 10 fps tick,
// and nothing ticks while the tab is hidden.
const fns = new Set();
let tick = 0, timer = 0;
function start() {
  if (timer) return;
  timer = setInterval(() => {
    if (document.hidden) return;
    tick++;
    for (const fn of fns) { try { fn(tick); } catch (e) { console.error(e); } }
  }, 100);
}
export function onTick(fn) { fns.add(fn); start(); return () => fns.delete(fn); }
export const now = () => tick;
