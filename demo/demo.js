import { CLEAR, CUT, DEFAULTS, DepthTransition, PALETTES, readPicture, stateAt } from '../dist/index.js?v=0.10.0';
import { estimateDepth } from '../dist/depth.js';
import { loading } from './loader.js?v=0.10.0';
import * as tweaks from './tweaks.js?v=0.10.0';
import { frames } from './frames.js?v=0.10.0';

const $ = (id) => document.getElementById(id);
const note = (text) => { $('note').textContent = text; };

/* ---- Pages: one scene each, read from the <picture> elements in index.html ---- */
const phone = matchMedia('(max-width: 700px)');
const made = new Map(); // a picture and its phone version are two scenes, each made once
function shipped() {
  return [...document.querySelectorAll('#pictures picture')].filter((el) => !(phone.matches && 'wide' in el.dataset)).map((el) => {
    const { id: key, name, title, credit } = { ...el.dataset, ...(phone.matches ? el.querySelector('source').dataset : {}) };
    const id = phone.matches ? `${key}-mobile` : key;
    if (!made.has(id)) made.set(id, { id, key, name, title, credit, ...readPicture(el) });
    return made.get(id);
  });
}
const pages = shipped();
let own = pages.length; // pages after these are the visitor's

/* ---- Settings are kept in this browser ---- */
const stage = new DepthTransition($('stage'), { content: $('page') });
let { mark, logo } = await tweaks.apply(stage);
const save = () => tweaks.write(stage.get(), mark, logo);

const FRAMES = 47; // the original is 47 frames long, so the ruler counts in frames
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let head = 0; // where we are on the ruler: 0 is the first picture, 1 the second, 1.36 the cut after it
let slow = false;
let timer = 0;

/** How many pages from the start are loaded: the videos arrive after the photos. */
const ready = () => { const i = pages.findIndex((p) => !stage.has(p.id)); return i < 0 ? pages.length : i; };
/** Load a page once. A video that cannot play, or is not wanted, becomes its still picture. */
function load(page) {
  page.job ??= (async () => {
    if (page.still && (calm.matches || !stage.supported)) return stage.load(page.id, page.still);
    try { await stage.load(page.id, page.scene); } catch (error) { if (!page.still) throw error; await stage.load(page.id, page.still); }
  })();
  return page.job;
}
const shown = () => Math.max(0, pages.findIndex((p) => p.id === stage.current));
const hold = (n, low, high) => Math.min(high, Math.max(low, n));

function render(i) {
  const page = pages[i];
  if (document.querySelector('h1').textContent !== page.title) document.querySelector('h1').textContent = page.title;
  document.querySelector('h1').classList.toggle('ink', Boolean(page.bright));
  const text = page.credit ?? 'Your file. It stays in this browser.';
  if ($('note').textContent !== text) note(text);
  [...$('nav').children].forEach((b, j) => (j === i ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current')));
}
/** Everything around the picture follows it: the ruler, the counter and the light in the room. */
function place(progress, state) {
  $('scrub').value = head * FRAMES;
  $('scrub').setAttribute('aria-valuetext', `${pages[shown()].name}, frame ${Math.round(progress * FRAMES)} of ${FRAMES}`);
  $('frame').textContent = `Frame ${Math.round(progress * FRAMES)} of ${FRAMES}`;
  light(state);
  drawRuler();
  if (progress > 0 && progress < 1) $('hover').classList.remove('on');
}
function links() {
  $('nav').replaceChildren(...pages.map((page, i) => {
    const button = Object.assign(document.createElement('button'), { textContent: page.name, onclick: () => open(i) });
    button.style.setProperty('--at', i / (pages.length - 1));
    return button;
  }));
  $('scrub').max = (pages.length - 1) * FRAMES;
}

/** This is all a site needs: load, go, and change the page in onCut. */
async function open(i) {
  still();
  const now = shown();
  if (!stage.has(pages[i].id)) note(`Loading ${pages[i].name}`);
  await load(pages[i]);
  if (i === now) return move(i);
  const done = await stage.go(pages[i].id, { onCut: () => render(i), onFrame: (p, state) => { head = now + (i - now) * p; place(p, state); }, speed: slow ? 0.2 : 1 });
  if (done) move(i);
  return done;
}
const next = () => open((shown() + 1) % pages.length);

/** Go to any place on the ruler. Between two pictures this draws that exact frame of the transition. */
function move(to) {
  head = hold(to, 0, ready() - 1);
  const i = Math.min(Math.floor(head), pages.length - 2);
  const t = head - i;
  const [from, into] = [pages[i].id, pages[i + 1].id];
  if (t < 1e-4) stage.show(from);
  else if (t > 0.9999) stage.show(into);
  else stage.seek(from, into, t);
  render(t < CUT ? i : i + 1);
  place(t, t < 1e-4 || t > 0.9999 ? CLEAR : stateAt(t, stage.get()));
}

/* ---- Scrolling and swiping move along the ruler, and let go into the nearest picture ---- */
let aim = null;
let way = 1;
let loop = 0;
let idle = 0;
function still() { clearTimeout(timer); clearTimeout(idle); cancelAnimationFrame(loop); loop = 0; aim = null; }
function pull(to) {
  clearTimeout(timer);
  const goal = hold(to, 0, ready() - 1);
  if (calm.matches) { // no moving pictures: a scroll changes the picture at once
    if (Math.abs(goal - shown()) > 0.15) { open(goal > shown() ? Math.ceil(goal) : Math.floor(goal)); }
    return;
  }
  if (goal !== (aim ?? head)) way = Math.sign(goal - (aim ?? head));
  aim = goal;
  cancelAnimationFrame(loop);
  const step = () => { move(Math.abs(aim - head) < 5e-4 ? aim : head + (aim - head) * 0.18); loop = requestAnimationFrame(step); };
  loop = requestAnimationFrame(step);
}
function release() {
  cancelAnimationFrame(loop);
  aim = null;
  const t = head % 1;
  if (t < 1e-4) { move(Math.round(head)); return; }
  const goal = way > 0 ? (t > 0.08 ? Math.ceil(head) : Math.floor(head)) : (t < 0.92 ? Math.floor(head) : Math.ceil(head));
  const sign = Math.sign(goal - head);
  let last = performance.now();
  const step = (now) => { // the rest plays at the speed it was made for
    head += sign * (Math.max(0, now - last) / (stage.get().seconds * 1000)) * (slow ? 0.2 : 1);
    last = now;
    if ((goal - head) * sign <= 0) { move(goal); return; }
    move(head);
    loop = requestAnimationFrame(step);
  };
  loop = requestAnimationFrame(step);
}
const busy = () => stage.running || document.body.classList.contains('loading');
addEventListener('wheel', (e) => {
  if (e.target.closest?.('#panel') || e.ctrlKey) return;
  e.preventDefault();
  if (past(e.deltaY) || busy()) return;
  const size = (Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX) * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 600 : 1);
  pull((aim ?? head) + hold(size, -240, 240) / 1100);
  clearTimeout(idle);
  if (!calm.matches) idle = setTimeout(release, 160);
}, { passive: false });

/* ---- After the last picture comes the end: all frames of the effect in one picture ---- */
const end = frames({
  stage,
  // two photos that look very different. A phone has other pictures
  pair: async () => { const two = phone.matches ? [pages[1], pages[2]] : [pages[3], pages[2]]; await Promise.all(two.map(load)); return two.map((page) => page.id); },
  rest: () => move(head),
  start: () => open(0),
});
$('frames').onclick = () => { if (!busy()) { still(); move(Math.round(head)); end.show(true); } };
let over = 0; // how far a new scroll has gone past the last picture, or back from the end
let lastWheel = 0;
/** Only a new scroll goes past the last picture, not the rest of the one that brought you there. */
function past(delta) {
  const now = performance.now();
  const pause = now - lastWheel;
  lastWheel = now;
  const last = end.open || (delta > 0 && head >= pages.length - 1 - 1e-4 && aim === null && !loop);
  if (!last) { over = 0; return false; }
  if (over === 0 && pause < 180) return true;
  if (over === 0 || pause > 1500) over = 1e-6;
  over += end.open ? -delta : delta;
  if (over > 160) { over = 0; if (end.open) end.show(false); else if (!busy()) end.show(true); }
  return true;
}

let touch = null;
let swiped = false;
$('stage').onpointerdown = (e) => {
  swiped = false;
  if (e.pointerType === 'mouse' || busy()) return;
  still();
  touch = { x: e.clientX, y: e.clientY, head };
  $('stage').setPointerCapture(e.pointerId);
};
$('stage').onpointermove = (e) => {
  if (!touch) return;
  const [dx, dy] = [touch.x - e.clientX, touch.y - e.clientY];
  if (!swiped && Math.hypot(dx, dy) < 10) return;
  swiped = true;
  if (touch.head >= pages.length - 1 - 1e-4 && Math.max(dy, dx) > 70) { touch = null; end.show(true); return; }
  pull(touch.head + (Math.abs(dy) > Math.abs(dx) ? dy / innerHeight : dx / innerWidth) * 1.3);
};
$('stage').onpointerup = $('stage').onpointercancel = () => { if (touch && swiped && !calm.matches) release(); touch = null; };
$('scrub').oninput = (e) => { still(); move(+e.target.value / FRAMES); };
$('scrub').onkeydown = (e) => { // the arrow keys go one frame at a time
  const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
  if (!step) return;
  e.preventDefault();
  still();
  move((Math.round(head * FRAMES) + step) / FRAMES);
};

/* ---- The ruler ---- */
const ruler = $('ticks').getContext('2d');
function drawRuler() {
  const { clientWidth: w, clientHeight: h } = $('ticks');
  const dpr = Math.min(3, devicePixelRatio || 1);
  if ($('ticks').width !== Math.round(w * dpr) || $('ticks').height !== Math.round(h * dpr)) { $('ticks').width = Math.round(w * dpr); $('ticks').height = Math.round(h * dpr); }
  ruler.setTransform(dpr, 0, 0, dpr, 0, 0);
  ruler.clearRect(0, 0, w, h);
  ruler.fillStyle = getComputedStyle($('ruler')).color;
  const total = (pages.length - 1) * FRAMES;
  const every = Math.max(1, Math.ceil((5 * total) / w)); // never closer than 5 px
  const at = head * FRAMES;
  const tick = (frame, tall, alpha) => {
    ruler.globalAlpha = alpha;
    ruler.fillRect(Math.round((frame / total) * (w - 1) * dpr) / dpr, 6, 1, tall);
  };
  for (let p = 0; p < pages.length; p++) {
    const start = p * FRAMES;
    const near = (frame) => Math.exp(-((((frame - at) / total) * w / 26) ** 2));
    tick(start, 14 + 8 * near(start), 0.55 + 0.45 * near(start));
    if (p === pages.length - 1) break;
    tick(start + CUT * FRAMES, 11 + 9 * near(start + 17), 0.55 + 0.45 * near(start + 17));
    for (let f = every; f < FRAMES - every / 2; f += every) if (Math.abs(f - 17) >= every / 2) tick(start + f, 6 + 12 * near(start + f), 0.32 + 0.6 * near(start + f));
  }
  ruler.globalAlpha = 1;
  ruler.fillRect(hold((at / total) * (w - 1) - 0.5, 0, w - 2), 0, 2, 28);
}
new ResizeObserver(() => { if (!document.body.classList.contains('loading')) drawRuler(); }).observe($('ticks'));

/* ---- The light in the room: from the picture while it rests, from the effect while it plays ---- */
const PAPER = [239, 241, 242];
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const blend = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
function light({ wipe, cycles, incoming }) {
  const palette = stage.get().palette.map(rgb);
  const cover = 1 - wipe;
  const [low, high] = pages[shown()].tint ?? [[226, 214, 214], [204, 206, 226]];
  const stops = [];
  for (let i = 0; i <= 12; i++) {
    const y = i / 12;
    const rest = y < 0.45 ? PAPER : y < 0.8 ? blend(PAPER, low, (y - 0.45) / 0.35) : blend(low, high, (y - 0.8) / 0.2);
    const place = (((y * 0.8 + cycles * (incoming ? 0.3 : -0.3)) % 1) + 1) % 1 * 6;
    const color = blend(palette[Math.floor(place) % 6], palette[(Math.floor(place) + 1) % 6], place % 1);
    const rise = hold((y - 0.12) / 0.7, 0, 1);
    stops.push(`rgb(${blend(rest, color, cover * rise * rise * (3 - 2 * rise)).map(Math.round)}) ${(y * 100).toFixed(1)}%`);
  }
  $('room').style.background = `linear-gradient(${stops})`;
}
/** Two pale colours from a picture: one from its lower part, one from its sky. */
function tint(image) {
  const c = Object.assign(document.createElement('canvas'), { width: 24, height: 24 });
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(image, 0, 0, 24, 24);
  return [[12, 12], [0, 9]].map(([top, rows]) => {
    const d = x.getImageData(0, top, 24, rows).data;
    const sum = [0, 0, 0];
    let weight = 1e-6;
    for (let i = 0; i < d.length; i += 4) {
      const most = Math.max(d[i], d[i + 1], d[i + 2]);
      const strong = ((most - Math.min(d[i], d[i + 1], d[i + 2])) / 255) ** 1.5 * (most / 255); // vivid pixels count more
      weight += strong;
      for (let j = 0; j < 3; j++) sum[j] += (d[i + j] / 255) * strong;
    }
    const mean = sum.map((v) => v / weight);
    const most = Math.max(...mean, 0.01);
    return mean.map((v) => 255 * (1 - (1 - v / most) * 0.42) * 0.93);
  });
}

/** Is the picture too bright for a white title? Looks at the corner where the title sits, as this screen crops it. */
function thumb(image) {
  const [w, h] = [image.naturalWidth || image.width, image.naturalHeight || image.height];
  const c = Object.assign(document.createElement('canvas'), { width: 120, height: Math.max(8, Math.round((120 * h) / w)) });
  c.getContext('2d', { willReadFrequently: true }).drawImage(image, 0, 0, c.width, c.height);
  return c;
}
function measure() {
  const screen = $('film').offsetWidth / $('film').offsetHeight;
  for (const page of pages) {
    if (!page.thumb) continue;
    const { width: w, height: h } = page.thumb;
    const [fx, fy] = page.scene.focus ?? [0.5, 0.5];
    const [vw, vh] = [Math.min(w, h * screen), Math.min(h, w / screen)]; // the part object-fit: cover leaves visible
    const area = [(w - vw) * fx, (h - vh) * fy + vh * 0.91, vw * 0.4, vh * 0.06].map(Math.round);
    const d = page.thumb.getContext('2d').getImageData(area[0], area[1], Math.max(1, area[2]), Math.max(1, area[3])).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    page.bright = sum / (d.length / 4) > 168;
  }
  document.querySelector('h1').classList.toggle('ink', Boolean(pages[shown()].bright));
}

/* ---- Layout: the picture is framed on the page, or fills the screen ---- */
let full = false;
let frame = null; // where the picture is on the screen
function layout() {
  const [w, h] = [$('film').offsetWidth, $('film').offsetHeight];
  const small = phone.matches;
  const panel = !$('panel').hidden;
  const right = panel && !small ? 320 : 0;
  const top = document.querySelector('header').offsetHeight + (small ? 4 : h < 520 ? 4 : 30);
  const foot = panel && small ? $('panel').offsetHeight : document.querySelector('footer').offsetHeight;
  const room = h - top - foot - 72 - (small || h < 520 ? 8 : 26); // 72 is the ruler with its names
  const k = Math.max(0.1, Math.min(w > h ? (h < 520 ? 0.7 : 0.56) : small ? 0.82 : 0.76, room / h, (w - right - 32) / w));
  const [fw, fh] = [w * k, h * k];
  const x = (w - right - fw) / 2;
  const y = top + Math.max(0, (room - h * k) / 2);
  frame = { x, y, width: fw, height: fh };
  const s = document.documentElement.style;
  const edge = 16;
  s.setProperty('--x', full ? '0px' : `${x}px`);
  s.setProperty('--y', full ? '0px' : `${y}px`);
  s.setProperty('--k', full ? 1 : k);
  // On a narrow frame the ruler keeps the width of the page, so the names still fit.
  const rw = full || fw < 420 ? w - right - edge * 2 : fw;
  s.setProperty('--rw', `${rw}px`);
  s.setProperty('--rx', `${(w - right - rw) / 2}px`);
  s.setProperty('--ry', `${full ? h - foot - 74 : y + fh + 12}px`);
  s.setProperty('--lift', `${foot + 60}px`);
  measure();
}
addEventListener('resize', layout);
async function screen(on) {
  if (busy()) return;
  still();
  full = on;
  head = shown();
  document.body.classList.toggle('full', full);
  $('full').textContent = full ? 'Close' : 'Full screen';
  layout();
  // The effect plays while the frame grows or shrinks, and brings back the same picture.
  if (await stage.go(stage.current, { replay: true, onFrame: place, speed: slow ? 0.2 : 1 })) move(head);
}
$('full').onclick = () => screen(!full);
$('stage').onclick = () => { if (swiped) return; if (full) next(); else screen(true); };
$('next').onclick = next;
addEventListener('pointermove', (e) => {
  const on = e.pointerType === 'mouse' && e.target === $('stage') && !busy() && !loop;
  $('hover').classList.toggle('on', on);
  if (!on) return;
  $('hover').textContent = full ? 'Next' : 'Full screen';
  $('hover').style.transform = `translate(${Math.min(e.clientX, innerWidth - 100)}px, ${e.clientY}px)`;
});
addEventListener('keydown', (e) => {
  if (end.open) { if (e.key === 'Escape') { end.show(false); $('frames').focus(); } return; }
  if (e.key === 'Escape') { if (!$('panel').hidden) toggle(false); else if (full) screen(false); return; }
  if (/^(INPUT|SELECT)$/.test(e.target.tagName) || busy()) return;
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next();
  if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') open((shown() + pages.length - 1) % pages.length);
});

$('slow').onclick = (e) => { slow = !slow; e.currentTarget.setAttribute('aria-pressed', slow); };

/* ---- Tweak panel: setting, label, min, max, step, how to show it, and the frame that shows it best ---- */
const plain = (digits) => (v) => v.toFixed(digits);
const percent = (v) => `${Math.round(v * 100)}%`;
const GROUPS = [
  ['Timing', [['seconds', 'Length', 0.6, 4, 0.01, (v) => `${v.toFixed(2)} s`, 12]]],
  ['Blur and zoom', [['blur', 'Blur at the cut', 0, 150, 1, plain(0), 17], ['zoom', 'Zoom at the cut', 0, 0.8, 0.01, percent, 17]]],
  ['Depth', [['depthCurve', 'Depth curve', 0.3, 2.5, 0.05, plain(2), 22], ['softness', 'Edge softness', 0.01, 0.8, 0.01, percent, 9], ['parallax', 'Follow the mouse', 0, 1, 0.01, percent, null]]],
  ['Colour', [['bands', 'Colour bands', 0.4, 10, 0.1, plain(1), 9], ['color', 'Colour strength', 0, 1, 0.01, percent, 9]]],
  ['Ring', [['ring', 'Ring strength', 0, 1, 0.01, percent, 22.5], ['ringWidth', 'Ring width', 40, 700, 1, plain(0), 22.5], ['markSpacing', 'Mark spacing', 18, 140, 1, plain(0), 22.5]]],
];
const ROWS = GROUPS.flatMap(([, rows]) => rows);
const NAMES = Object.keys(PALETTES);
const title = (name) => name[0].toUpperCase() + name.slice(1);
// Phones get the settings that change the look most. The rest are for wider screens.
const MAIN = ['seconds', 'blur', 'depthCurve', 'color'];
const extra = {
  Depth: '<label class="check wide"><input type="checkbox" id="reverse">Reverse the depth order</label>',
  Colour: `<div class="pick"><label for="palette">Palette</label><select id="palette">${NAMES.map((n) => `<option value="${n}">${title(n)}</option>`).join('')}<option value="custom" disabled>Custom</option></select></div>
    <div class="sw wide">${DEFAULTS.palette.map((_, i) => `<input type="color" id="c${i}" aria-label="Palette colour ${i + 1}">`).join('')}</div>`,
  Ring: `<div class="pick"><label for="mark">Mark</label><select id="mark"><option value="bar">Bar</option><option value="dot">Dot</option><option value="plus">Plus</option><option value="logo" disabled>Your logo</option></select></div>
    <label class="file wide">Use your logo<input type="file" id="logo" accept="image/*"></label>`,
};
$('rows').innerHTML = GROUPS.map(([group, rows]) => `<h2>${group}</h2>${rows.map(([k, label, min, max, step]) =>
  `<div class="row${MAIN.includes(k) ? '' : ' wide'}"><label for="s-${k}">${label}</label><output id="o-${k}"></output><input type="range" id="s-${k}" min="${min}" max="${max}" step="${step}"></div>`).join('')}${extra[group] ?? ''}`).join('');

function sync() {
  const s = stage.get();
  for (const [k, , , , , show] of ROWS) {
    $('s-' + k).value = s[k];
    $('o-' + k).textContent = show(s[k]);
    $('s-' + k).parentElement.classList.toggle('on', s[k] !== DEFAULTS[k]);
  }
  $('reverse').checked = s.reverse;
  s.palette.forEach((c, i) => { $('c' + i).value = c; });
  $('palette').value = NAMES.find((n) => PALETTES[n].join() === s.palette.join()) ?? 'custom';
  $('mark').options[3].disabled = !logo;
  $('mark').value = mark;
}
/** Hold on the frame that shows the setting best while a control moves, then play it through. */
async function changed(settings, frame, replay) {
  stage.set(settings);
  sync();
  save();
  if (frame === null) return; // this one shows on a picture at rest, while the mouse moves
  still();
  const from = Math.min(Math.floor(head), ready() - 2);
  move(from + frame / FRAMES);
  if (replay) timer = setTimeout(() => { move(from); open(from + 1); }, 450);
}
for (const [k, , , , , , frame] of ROWS) {
  $('s-' + k).oninput = (e) => changed({ [k]: +e.target.value }, frame, false);
  $('s-' + k).onchange = (e) => changed({ [k]: +e.target.value }, frame, true);
}
$('reverse').onchange = (e) => changed({ reverse: e.target.checked }, 9, true);
$('palette').onchange = (e) => changed({ palette: PALETTES[e.target.value] }, 9, true);
DEFAULTS.palette.forEach((_, i) => {
  const palette = (value) => stage.get().palette.map((c, j) => (j === i ? value : c));
  $('c' + i).oninput = (e) => changed({ palette: palette(e.target.value) }, 9, false);
  $('c' + i).onchange = (e) => changed({ palette: palette(e.target.value) }, 9, true);
});
$('mark').onchange = (e) => { mark = e.target.value; stage.setMark(mark === 'logo' ? logo : mark); changed({}, 22.5, true); };

/** Any logo becomes a white shape: a plain background is taken away first. */
async function shape(file) {
  const image = await createImageBitmap(file);
  const z = Math.min(1, 256 / Math.max(image.width, image.height));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(image.width * z)), height: Math.max(1, Math.round(image.height * z)) });
  const x = canvas.getContext('2d', { willReadFrequently: true });
  x.drawImage(image, 0, 0, canvas.width, canvas.height);
  const pixels = x.getImageData(0, 0, canvas.width, canvas.height);
  const d = pixels.data;
  let clear = false;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 200) { clear = true; break; }
  const [r, g, b] = d;
  if (!clear) for (let i = 0; i < d.length; i += 4) d[i + 3] = Math.min(255, 3 * Math.hypot(d[i] - r, d[i + 1] - g, d[i + 2] - b));
  x.putImageData(pixels, 0, 0);
  return canvas;
}
$('logo').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try { logo = await shape(file); } catch { note('That file is not a picture this browser can read.'); return; }
  $('mark').options[3].disabled = false;
  mark = 'logo';
  stage.setMark(logo);
  changed({}, 22.5, true);
};
$('reset').onclick = () => { mark = 'bar'; stage.setMark(mark); changed({ ...DEFAULTS }, 9, true); };
$('first').onclick = () => changed({ ...DEFAULTS, depthCurve: 1 }, 22, true);
$('copy').onclick = async (e) => {
  const button = e.currentTarget;
  try { await navigator.clipboard.writeText(`const settings = ${JSON.stringify(stage.get(), null, 2)};`); button.textContent = 'Copied'; } catch { button.textContent = 'Copy was blocked'; }
  setTimeout(() => { button.textContent = 'Copy settings'; }, 1600);
};
function toggle(show) { $('panel').hidden = !show; document.body.classList.toggle('tweaking', show); $('tweak').setAttribute('aria-expanded', show); layout(); if (!show) $('tweak').focus({ preventScroll: true }); }
$('tweak').onclick = () => toggle($('panel').hidden);
$('close').onclick = () => toggle(false);

/* ---- Your own images, or clips made with `npx depth-map clip.mp4` ---- */
let adding = false;
async function add(files) {
  if (adding || !files.length) return;
  adding = true;
  $('addText').textContent = 'Working…';
  const first = pages.length;
  let trouble = '';
  for (const [i, file] of [...files].entries()) {
    try {
      const n = pages.length - own + 1;
      const page = { id: `yours-${n}`, name: `Yours ${n}`, title: file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 28) };
      if (file.type.startsWith('video/')) page.scene = { video: URL.createObjectURL(file) };
      else {
        const image = await createImageBitmap(file);
        note(`Reading the depth of image ${i + 1} of ${files.length}`);
        const depth = await estimateDepth(image, { onProgress: (got) => note(`Getting the depth model, first time only: ${Math.round(got / 1e6)} of 27 MB`) });
        page.scene = { image, depth, focus: [0.5, 0.42] };
        page.tint = tint(image);
        page.thumb = thumb(image);
      }
      await load(page);
      pages.push(page);
      measure();
    } catch (error) { console.error(error); trouble = `${file.name} did not work. Images need to be JPG, PNG or WebP, and videos need to come from the depth-map command.`; }
  }
  adding = false;
  $('addText').textContent = 'Add images';
  if (pages.length > first) { links(); move(head); await open(first); }
  if (trouble) note(trouble);
}
$('add').onchange = (e) => { const files = [...e.target.files]; e.target.value = ''; add(files); };
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => { e.preventDefault(); add([...e.dataTransfer.files]); });

/* ---- Start ---- */
const picture = (url) => new Promise((resolve, reject) => { const image = new Image(); image.onload = () => resolve(image); image.onerror = reject; image.src = url; });
links();
sync();
layout();
/** Load a photo, or the still of a video, and look at its colours. */
async function look(page) {
  if (page.thumb) return;
  const image = await picture((page.still ?? page.scene).image);
  if (!page.still) page.scene = { ...page.scene, image };
  page.tint = tint(image);
  page.thumb = thumb(image);
}
const photos = (list, seen = () => {}) => Promise.all(list.filter((page) => !page.still).map(async (page) => { await look(page); await load(page); seen(); }));
/** The videos follow while the visitor is already looking around. */
function videos(list) {
  for (const page of list) if (page.still) {
    look(page).then(measure, () => {});
    load(page).catch(() => note(`${page.name} did not load.`));
  }
}
let loaded = 0;
note('');
const { image: firstImage, depth: firstDepth } = pages[0].still ?? pages[0].scene;
layout();
const loader = loading({
  image: firstImage,
  depth: firstDepth,
  focus: pages[0].scene.focus,
  still: () => ({ x: frame.x + frame.width * 0.09, y: frame.y + frame.height * 0.09, width: frame.width * 0.82, height: frame.height * 0.82 }),
  place: () => frame,
});
await photos(pages, () => {
  loaded++;
  loader.set(loaded / pages.filter((page) => !page.still).length);
}).catch(() => { loader.fail('The pictures did not load. Check the connection and reload the page.'); throw new Error('pictures'); });
videos(pages);

await loader.finish();
// The still lies where the first picture is, so the page only has to appear around it.
render(0);
layout();
move(0);
document.body.classList.remove('loading');
loader.leave();
if (!calm.matches) timer = setTimeout(() => { if (head === 0 && !stage.running && !loop) next(); }, 1900);

/* ---- A turned phone or a resized window can need the other pictures ---- */
async function swap() {
  const wide = phone.matches;
  const list = shipped();
  try { await photos(list); } catch { return; }
  if (wide !== phone.matches || pages[0] === list[0]) return; // turned back while loading
  still();
  const { key, id } = pages[shown()];
  pages.splice(0, own, ...list);
  own = list.length;
  links();
  let i = pages.findIndex((page) => (key ? page.key === key : page.id === id));
  if (i < 0 || !stage.has(pages[i].id)) i = 0;
  head = i;
  move(i);
  layout();
  videos(list);
}
phone.addEventListener('change', swap);
if (pages[0] !== shipped()[0]) swap(); // it was turned while the page opened
window.stage = stage; // to try things in the console: stage.set({ blur: 90 })
