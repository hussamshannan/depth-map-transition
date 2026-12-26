/*
 * The ruler of the main demo, on the pages: one tick for every second frame, a long one at every page, a middle one at
 * every cut. Drag it to move through the effect. Let go and it plays on into the page you see. Without script the menu
 * keeps the plain ruler of site.css.
 */
import { CUT } from '../../dist/index.js';

const FRAMES = 47;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const phone = matchMedia('(max-width: 700px)');
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));

let pages;
let nav;
let canvas;
let input;
let links = []; // the names that show on this screen
let stops = []; // the page behind each name, once it is loaded
let home = 0; // the page we are on
let head = 0; // the mark: 0 is the first page, 1 the second, 1.36 the cut after it
let want = null; // where a drag points, which can be further than what has loaded
let trip = null; // a page change that the mark follows
let loop = 0;

/** The place of a name. One that is left out on phones stands between its neighbours. */
function spot(link) {
  const i = links.indexOf(link);
  if (i >= 0 || !link) return Math.max(0, i);
  return links.filter((other) => other.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).length - 0.5;
}

/* ---- Loading ---- */
const ready = (i) => Boolean(stops[i]?.id) && pages.stage.has(stops[i].id);
function load(i) {
  if (!links[i]) return null;
  if (stops[i] && (!stops[i].id || ready(i))) return stops[i].job;
  const stop = { id: null, heading: '' };
  stops[i] = stop;
  stop.job = pages.page(new URL(links[i].href)).then(async ({ scene, container }) => {
    await pages.load(scene);
    stop.heading = container.querySelector('h1').innerHTML;
    stop.id = scene.id;
    if (want !== null && !pages.running) move(want);
  }).catch(() => { if (stops[i] === stop) stops[i] = undefined; });
  return stop.job;
}
/** The neighbours when the ruler is pointed at, and everything, nearest first, while it is dragged. */
async function prepare() {
  const [low, high] = [Math.floor(home), Math.ceil(home)];
  for (let far = 0; far < links.length; far++) {
    if (far > 1 && want === null) return;
    await Promise.all([load(low - far), load(high + far)]);
  }
}
/** How far the mark can go now: the loaded pages around this one. */
function reach() {
  let [low, high] = [Math.floor(home), Math.ceil(home)];
  if (!ready(low) || !ready(high)) return [home, home];
  while (ready(low - 1)) low--;
  while (ready(high + 1)) high++;
  return [low, high];
}

/* ---- Moving ---- */
function move(to) {
  const [low, high] = reach();
  if (low === high) return;
  head = clamp(to, low, high);
  const i = Math.min(Math.floor(head), links.length - 2);
  const t = head - i;
  const { stage } = pages;
  if (t < 1e-4) stage.show(stops[i].id);
  else if (t > 0.9999) stage.show(stops[i + 1].id);
  else stage.seek(stops[i].id, stops[i + 1].id, t);
  const shown = t < CUT ? i : i + 1;
  const h1 = pages.container.querySelector('h1');
  if (h1.innerHTML !== stops[shown].heading) h1.innerHTML = stops[shown].heading;
  for (const link of nav.querySelectorAll('a')) if (link === links[shown]) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
  draw();
}
/** Let go: the rest plays at its own speed, into the page whose picture shows. */
function release() {
  if (want === null) return;
  const to = Math.floor(want) + (want % 1 < CUT ? 0 : 1);
  want = null;
  if (pages.running) return;
  const [low, high] = reach();
  if (to < low || to > high) { void pages.go(links[to].href); return; } // not here yet, so go there as a click does
  const way = Math.sign(to - head);
  let last = performance.now();
  const step = (now) => {
    if (pages.running) return;
    head += (way * Math.max(0, now - last)) / (pages.stage.get().seconds * 1000);
    last = now;
    if (!calm.matches && (to - head) * way > 0) { move(head); loop = requestAnimationFrame(step); return; }
    move(to);
    if (to === home) rest(); else void pages.go(links[to].href, { play: false }); // its picture is already on screen
  };
  cancelAnimationFrame(loop);
  loop = requestAnimationFrame(step);
}

/** A page change begins: the mark travels along with the effect. */
export function depart(url) {
  if (!pages) return;
  cancelAnimationFrame(loop);
  want = null;
  trip = { from: head, to: spot([...nav.querySelectorAll('a')].find((link) => new URL(link.href).pathname === url.pathname)), first: null };
}
/** Everything stands still: the mark is at the page we are on. */
export function rest() {
  if (!pages) return;
  cancelAnimationFrame(loop);
  want = trip = null;
  pages.current();
  home = head = spot(nav.querySelector('a[aria-current]'));
  draw();
}

/* ---- Drawing, the same as in demo.js ---- */
function draw() {
  const { clientWidth: w, clientHeight: h } = canvas;
  if (!w) return;
  const total = (links.length - 1) * FRAMES;
  const at = head * FRAMES;
  if (want === null) input.value = at;
  input.setAttribute('aria-valuetext', links[Math.round(head)].innerText);
  const dpr = Math.min(3, devicePixelRatio || 1);
  const [wide, high] = [Math.round(w * dpr), Math.round(h * dpr)];
  if (canvas.width !== wide || canvas.height !== high) { canvas.width = wide; canvas.height = high; }
  const pen = canvas.getContext('2d');
  pen.setTransform(dpr, 0, 0, dpr, 0, 0);
  pen.clearRect(0, 0, w, h);
  pen.fillStyle = getComputedStyle(nav).color;
  const every = Math.max(1, Math.ceil((5 * total) / w)); // never closer than 5 px
  const near = (frame) => Math.exp(-((((frame - at) / total) * w / 26) ** 2));
  const tick = (frame, tall, alpha) => {
    pen.globalAlpha = alpha;
    pen.fillRect(Math.round((frame / total) * (w - 1) * dpr) / dpr, 6, 1, tall);
  };
  for (let p = 0; p < links.length; p++) {
    const start = p * FRAMES;
    tick(start, 14 + 8 * near(start), 0.55 + 0.45 * near(start));
    if (p === links.length - 1) break;
    tick(start + CUT * FRAMES, 11 + 9 * near(start + 17), 0.55 + 0.45 * near(start + 17));
    for (let f = every; f < FRAMES - every / 2; f += every) if (Math.abs(f - 17) >= every / 2) tick(start + f, 6 + 12 * near(start + f), 0.32 + 0.6 * near(start + f));
  }
  pen.globalAlpha = 1;
  pen.fillRect(clamp((at / total) * (w - 1) - 0.5, 0, w - 2), 0, 2, 28);
}

export function ruler(site) {
  pages = site;
  nav = document.querySelector('#smooth-content > nav');
  canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  input = Object.assign(document.createElement('input'), { type: 'range', min: 0, step: 0.05 });
  input.setAttribute('aria-label', 'Move through the pages');
  nav.append(canvas, input); // after the names, whose places in site.css are counted from the first
  nav.classList.add('ruled');

  const fit = () => {
    links = [...nav.querySelectorAll('a')].filter((link) => !(phone.matches && link.classList.contains('wide')));
    stops = [];
    input.max = (links.length - 1) * FRAMES;
    if (!pages.running) rest();
  };
  fit();
  phone.addEventListener('change', fit);
  new ResizeObserver(draw).observe(canvas);

  // The effect tells the mark how far it is
  const { stage } = pages;
  const go = stage.go;
  stage.go = (to, options = {}) => go.call(stage, to, {
    ...options,
    onFrame(progress, state) {
      options.onFrame?.(progress, state);
      if (!trip) return;
      trip.first ??= Math.min(progress, 0.99);
      head = trip.from + (trip.to - trip.from) * clamp((progress - trip.first) / (1 - trip.first), 0, 1);
      draw();
    },
  });

  input.addEventListener('pointerenter', () => { if (!pages.running && stage.current !== null) void prepare(); });
  input.addEventListener('input', () => {
    if (pages.running || stage.current === null) return;
    cancelAnimationFrame(loop);
    const fresh = want === null;
    want = +input.value / FRAMES;
    if (fresh) void prepare();
    move(want);
  });
  for (const name of ['change', 'pointerup', 'pointercancel']) input.addEventListener(name, release);
  // With the keyboard, an arrow goes to the next page
  input.addEventListener('keydown', (event) => {
    const [after, before] = [Math.floor(home) + 1, Math.ceil(home) - 1];
    const to = { ArrowRight: after, ArrowUp: after, PageUp: after, ArrowLeft: before, ArrowDown: before, PageDown: before, Home: 0, End: links.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    if (!links[to] || to === home || pages.running) return;
    void pages.go(links[to].href).then(() => input.focus({ preventScroll: true }));
  });
}
