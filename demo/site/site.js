import { CUT, DEFAULTS, readPicture } from '../../dist/index.js';
import { startPages } from '../../dist/pages.js?v=0.7.2';
import { loading } from '../loader.js?v=0.7.2';

// This is the whole setup. Each page names its own picture on its <main> element.
// On phones some pages have another picture, so they have another heading as well. The tab follows the one that shows.
const pages = startPages({
  onEnter({ container }) { document.title = `${container.querySelector('h1').innerText} | depth-map-transition`; },
});

// The switch: on plays the effect, off changes pages at once, still without a reload.
const box = document.querySelector('.play input');
try { box.checked = localStorage.getItem('depth-play') !== 'off'; } catch { /* storage can be blocked */ }
// Phones have no room for the switch, so there the effect always plays.
const phone = matchMedia('(max-width: 700px)');
pages.play = () => phone.matches || box.checked;
box.parentElement.hidden = false;
box.onchange = () => {
  try { localStorage.setItem('depth-play', box.checked ? 'on' : 'off'); } catch { /* the switch still works for this visit */ }
};
window.pages = pages;

/* ---- The loading screen, on the first page of a visit only. Later pages arrive behind the effect. ---- */
const element = document.querySelector('picture[data-depth-scene]');
const { scene, still } = readPicture(element);
const loader = loading({
  depth: (still ?? scene).depth,
  focus: scene.focus,
  palette: DEFAULTS.palette,
  place: () => ({ x: 0, y: 0, width: pages.stage.canvas.offsetWidth, height: pages.stage.canvas.offsetHeight }),
});
loader.set(0.3); // the code is here
const first = element.querySelector('img');
if (first.complete) loader.set(0.65); else first.addEventListener('load', () => loader.set(0.65));
await pages.ready.catch(() => {});
await loader.finish();
const { stage } = pages;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
if (stage.current === null || !stage.supported || calm) loader.leave();
else { // the relief lies where the picture is: open with the second half of the effect
  const start = performance.now();
  const open = (now) => {
    if (pages.running) return;
    const p = CUT + Math.max(0, now - start) / (stage.get().seconds * 1000);
    if (p >= 1) { stage.show(stage.current); return; }
    stage.seek(stage.current, stage.current, p);
    requestAnimationFrame(open);
  };
  stage.seek(stage.current, stage.current, CUT);
  loader.leave();
  requestAnimationFrame(open);
}
// To try things in the console: pages.go('curve.html')
