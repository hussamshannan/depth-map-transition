import { startPages } from '../../dist/pages.js?v=0.7.0';

// This is the whole setup. Each page names its own picture on its <main> element.
const pages = startPages();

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
window.pages = pages; // to try things in the console: pages.go('curve.html')
