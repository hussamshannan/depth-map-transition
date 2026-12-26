/*
 * The end of every page: a sheet of paper with a window in it. The page's own picture is behind the window. It opens
 * covered in colour, and scrolling clears it, from the background forward. The sheet stands still while the page
 * slides off it, so the window never moves. On the way to another page it opens up to the whole screen.
 */
import { CUT, bezier, stateAt } from '../../dist/index.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const grow = bezier(0.76, 0, 0.18, 1);

/** The moment after the cut at which this much of the picture is clear: 0 is all colour, 1 is the picture. */
function moment(clear) {
  let [low, high] = [CUT, 1];
  for (let i = 0; i < 22; i++) { const t = (low + high) / 2; if (stateAt(t).wipe < clear) low = t; else high = t; }
  return high;
}

let pages;
let end;
let sheet;
let hole;
let placed = false; // the picture is in the window, not behind the whole page
let near = false; // most of the screen is the footer
let busy = false;
let seen = '';

/** Draw the picture for the window and put it there. The canvas keeps its size, so nothing is made again. */
function place({ left, top, width, height }) {
  const { canvas } = pages.stage;
  if (!pages.stage.supported) return;
  pages.stage.setShape({ width, height });
  canvas.style.transformOrigin = '0 0';
  canvas.style.transform = `translate(${left}px, ${top}px) scale(${width / canvas.offsetWidth}, ${height / canvas.offsetHeight})`;
  placed = true;
}
function back() {
  if (!placed) return;
  placed = false;
  pages.stage.setShape(null);
  pages.stage.canvas.style.transform = pages.stage.canvas.style.transformOrigin = '';
}

function update() {
  if (busy || pages.running || pages.stage.running || pages.stage.current === null) return;
  const { stage } = pages;
  const high = innerHeight;
  const top = end.getBoundingClientRect().top;
  const box = hole.getBoundingClientRect();
  const now = [top.toFixed(1), innerWidth, high, box.top, box.height, stage.current].join();
  if (now === seen) return;
  seen = now;
  const open = top < high - 1;
  near = top < high * 0.6;
  sheet.style.clipPath = `inset(${Math.max(0, Math.min(high, top))}px 0 0)`;
  // It starts to clear when most of the sheet is free, and is done a little before the end.
  const room = end.offsetHeight - high + high * 0.3;
  const way = calm.matches || !open ? 1 : Math.min(1, Math.max(0, (1.12 * (high * 0.3 - top)) / room));
  const at = way === 1 ? 0 : moment(way);
  if (open) { stage.setContent(null); place(box); } else back(); // the page itself stays sharp meanwhile
  stage.seek(stage.current, stage.current, at);
  if (!open) stage.setContent(pages.container);
}

/** Leaving the page. From the footer, the window opens to the whole screen while the colours come. */
export function leave() {
  busy = true;
  document.documentElement.classList.add('leaves');
  if (!near || !placed) { back(); return; }
  const box = hole.getBoundingClientRect();
  const time = calm.matches ? 1 : pages.stage.get().seconds * CUT * 1000;
  const start = performance.now();
  const step = (now) => {
    if (!busy) return;
    const e = grow(Math.min(1, (now - start) / time));
    const to = (from, goal) => from + (goal - from) * e;
    const next = { left: to(box.left, 0), top: to(box.top, 0), width: to(box.width, innerWidth), height: to(box.height, innerHeight) };
    place(next);
    hole.style.cssText = `position:fixed;left:${next.left}px;top:${next.top}px;width:${next.width}px;height:${next.height}px`;
    if (e < 1) requestAnimationFrame(step);
  };
  step(start);
}

/** The new page is in place, at the cut. */
export function arrive() {
  if (!pages) return;
  busy = near = false;
  seen = '';
  back();
  hole.style.cssText = '';
  sheet.style.clipPath = '';
  document.documentElement.classList.remove('leaves');
}

export function footer(site) {
  pages = site;
  end = document.querySelector('.end');
  sheet = end.querySelector('.sheet');
  hole = sheet.querySelector('.hole');
  const root = document.documentElement.classList;
  root.add('live');
  const moves = () => { root.toggle('moves', !calm.matches && pages.stage.supported); seen = ''; };
  moves();
  calm.addEventListener('change', moves);
  document.body.append(sheet); // out of the scrolling page, so it can stand still
  const up = sheet.querySelector('.up');
  up.hidden = false;
  up.onclick = () => scrollTo({ top: 0, behavior: calm.matches ? 'instant' : 'smooth' });
  // With the keyboard, the footer opens when one of its links is reached.
  sheet.addEventListener('focusin', (event) => { if (event.target.matches(':focus-visible')) scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }); });
  let frame = 0;
  const loop = () => { update(); frame = requestAnimationFrame(loop); };
  new IntersectionObserver(([{ isIntersecting }]) => {
    cancelAnimationFrame(frame);
    if (isIntersecting) loop(); else update();
  }).observe(end);
}
