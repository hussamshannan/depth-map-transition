import { readPicture } from '../../dist/index.js';
import { startPages } from '../../dist/pages.js?v=0.12.0';
import { loading } from '../loader.js?v=0.12.0';
import * as tweaks from '../tweaks.js?v=0.12.0';
import { arrive, footer, leave } from './footer.js?v=0.12.0';
import { depart, rest, ruler } from './ruler.js?v=0.12.0';
import { early, enter, hold, smooth } from './scroll.js?v=0.12.0';

// This is the whole setup. Each page names its own picture on its <main> element.
// On phones some pages have another picture, so they have another heading as well. The tab follows the one that shows.
const pages = startPages({
  onEnter({ container }) { document.title = `${container.querySelector('h1').innerText} | depth-map-transition`; enter(); arrive(); },
  onLeave(_, to) { hold(); leave(); depart(to); },
  onDone() { early(); rest(); },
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
// The effect uses what you set in the Tweak panel of the main demo.
void tweaks.apply(pages.stage);
tweaks.follow(pages.stage);
footer(pages);
ruler(pages);
window.pages = pages;
const scrolling = smooth();

/* ---- The loading screen, on the first page of a visit only. Later pages arrive behind the effect. ---- */
const element = document.querySelector('picture[data-depth-scene]');
const { scene, still } = readPicture(element);
const loader = loading({
  image: (still ?? scene).image,
  depth: (still ?? scene).depth,
  focus: scene.focus,
  still: () => { // a small copy of the screen, a little above the middle
    const [w, h] = [innerWidth, innerHeight];
    const k = w > h ? 0.44 : 0.6;
    return { x: (w * (1 - k)) / 2, y: h * (0.47 - k / 2), width: w * k, height: h * k };
  },
  place: () => ({ x: 0, y: 0, width: pages.stage.canvas.offsetWidth, height: pages.stage.canvas.offsetHeight }),
});
loader.set(0.6); // the code is here, the picture and its depth map are on their way
await pages.ready.catch(() => {});
await loader.finish();
loader.leave();
scrolling.then(early);
// To try things in the console: pages.go('curve.html')
