import { CUT, DEFAULTS, DepthTransition, PALETTES } from '../dist/index.js?v=0.2.0';
import { estimateDepth } from '../dist/depth.js';

const $ = (id) => document.getElementById(id);
const note = (text) => { $('note').textContent = text; };

/* ---- Pages: one scene each ---- */
const pages = [
  { id: 'coast', name: 'Coast', title: 'Leave the shore', by: 'Anubhav Saxena', scene: { image: 'media/coast.jpg', depth: 'media/coast.depth.jpg', focus: [0.72, 0.5] } },
  { id: 'road', name: 'Road', title: 'Two on the road', by: 'Alexandros Giannakakis', scene: { image: 'media/road.jpg', depth: 'media/road.depth.jpg', focus: [0.42, 0.5] } },
  { id: 'tide', name: 'Tide', title: 'Wait for the tide', by: 'Joshua Earle', scene: { image: 'media/tide.jpg', depth: 'media/tide.depth.jpg', focus: [0.47, 0.5] } },
];

/* ---- Settings are kept in this browser ---- */
const KEY = 'depth-map-transition-demo';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { return {}; } };
const saved = read();
let mark = ['dot', 'plus'].includes(saved.mark) ? saved.mark : 'bar';
let logo = null;
const stage = new DepthTransition($('stage'), { content: $('page') });
try { stage.set(saved.settings ?? {}); } catch { /* an old or broken save: keep the defaults */ }
if (mark !== 'bar') stage.setMark(mark);
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ settings: stage.get(), mark })); } catch { /* private window */ } };

const FRAMES = 47; // the original is 47 frames long, so the slider counts in frames
const place = (progress) => { $('scrub').value = progress * FRAMES; $('frame').textContent = `${Math.round(progress * FRAMES)} / ${FRAMES}`; };
let slow = false;
let timer = 0;
let from = 0; // the pair that the slider and the panel replay
let to = 1;

function render(i) {
  const page = pages[i];
  document.querySelector('h1').textContent = page.title;
  note(page.by ? `Photo: ${page.by}, Unsplash` : 'Your file. It stays in this browser.');
  [...$('nav').children].forEach((b, j) => (j === i ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
}
function links() {
  $('nav').replaceChildren(...pages.map((page, i) => Object.assign(document.createElement('button'), { textContent: page.name, onclick: () => open(i) })));
}
const shown = () => Math.max(0, pages.findIndex((p) => p.id === stage.current));

/** This is all a site needs: load, go, and change the page in onCut. */
async function open(i) {
  clearTimeout(timer);
  const now = shown();
  if (i !== now) [from, to] = [now, i];
  await stage.load(pages[i].id, pages[i].scene);
  return stage.go(pages[i].id, { onCut: () => render(i), onFrame: place, speed: slow ? 0.2 : 1 });
}
const next = () => open((shown() + 1) % pages.length);

/* ---- Slider ---- */
function seek(progress) {
  stage.seek(pages[from].id, pages[to].id, progress);
  render(progress < CUT ? from : to);
  place(progress);
}
$('scrub').oninput = (e) => { clearTimeout(timer); seek(+e.target.value / FRAMES); };
$('stage').onclick = $('next').onclick = next;
addEventListener('keydown', (e) => {
  if (/^(INPUT|SELECT)$/.test(e.target.tagName)) return;
  if (e.key === 'Escape') toggle(false);
  if (e.key === 'ArrowRight') next();
  if (e.key === 'ArrowLeft') open((shown() + pages.length - 1) % pages.length);
});

$('slow').onclick = (e) => { slow = !slow; e.currentTarget.setAttribute('aria-pressed', slow); };

/* ---- Tweak panel: setting, label, min, max, step, how to show it, and the frame that shows it best ---- */
const plain = (digits) => (v) => v.toFixed(digits);
const percent = (v) => `${Math.round(v * 100)}%`;
const GROUPS = [
  ['Timing', [['seconds', 'Length', 0.6, 4, 0.01, (v) => `${v.toFixed(2)} s`, 12]]],
  ['Blur and zoom', [['blur', 'Blur at the cut', 0, 150, 1, plain(0), 17], ['zoom', 'Zoom at the cut', 0, 0.8, 0.01, percent, 17]]],
  ['Depth', [['depthCurve', 'Depth curve', 0.3, 2.5, 0.05, plain(2), 22], ['softness', 'Edge softness', 0.01, 0.8, 0.01, percent, 9]]],
  ['Colour', [['bands', 'Colour bands', 0.4, 10, 0.1, plain(1), 9], ['color', 'Colour strength', 0, 1, 0.01, percent, 9]]],
  ['Ring', [['ring', 'Ring strength', 0, 1, 0.01, percent, 22.5], ['ringWidth', 'Ring width', 40, 700, 1, plain(0), 22.5], ['markSpacing', 'Mark spacing', 18, 140, 1, plain(0), 22.5]]],
];
const ROWS = GROUPS.flatMap(([, rows]) => rows);
const NAMES = Object.keys(PALETTES);
const title = (name) => name[0].toUpperCase() + name.slice(1);
const extra = {
  Depth: '<label class="check"><input type="checkbox" id="reverse">Reverse the depth order</label>',
  Colour: `<div class="pick"><label for="palette">Palette</label><select id="palette">${NAMES.map((n) => `<option value="${n}">${title(n)}</option>`).join('')}<option value="custom" disabled>Custom</option></select></div>
    <div class="sw">${DEFAULTS.palette.map((_, i) => `<input type="color" id="c${i}" aria-label="Palette colour ${i + 1}">`).join('')}</div>`,
  Ring: `<div class="pick"><label for="mark">Mark</label><select id="mark"><option value="bar">Bar</option><option value="dot">Dot</option><option value="plus">Plus</option><option value="logo" disabled>Your logo</option></select></div>
    <label class="file">Use your logo<input type="file" id="logo" accept="image/*"></label>`,
};
$('rows').innerHTML = GROUPS.map(([group, rows]) => `<h2>${group}</h2>${rows.map(([k, label, min, max, step]) =>
  `<div class="row"><label for="s-${k}">${label}</label><output id="o-${k}"></output><input type="range" id="s-${k}" min="${min}" max="${max}" step="${step}"></div>`).join('')}${extra[group] ?? ''}`).join('');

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
  $('mark').value = mark;
}
/** Hold on the frame that shows the setting best while a control moves, then play it through. */
async function changed(settings, frame, replay) {
  stage.set(settings);
  sync();
  save();
  clearTimeout(timer);
  if (stage.running || $('scrub').value <= 0 || $('scrub').value >= FRAMES) { from = shown(); to = (from + 1) % pages.length; }
  await Promise.all([from, to].map((i) => stage.load(pages[i].id, pages[i].scene)));
  seek(frame / FRAMES);
  if (replay) timer = setTimeout(() => { stage.show(pages[from].id); render(from); open(to); }, 450);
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
function toggle(show) { $('panel').hidden = !show; $('tweak').setAttribute('aria-expanded', show); }
$('tweak').onclick = () => toggle($('panel').hidden);
new ResizeObserver(() => document.documentElement.style.setProperty('--bar', `${document.querySelector('.bar').offsetHeight}px`)).observe(document.querySelector('.bar'));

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
      const n = pages.length - 2;
      const page = { id: `yours-${n}`, name: `Yours ${n}`, title: file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 28) };
      if (file.type.startsWith('video/')) page.scene = { video: URL.createObjectURL(file) };
      else {
        const image = await createImageBitmap(file);
        note(`Reading the depth of image ${i + 1} of ${files.length}`);
        const depth = await estimateDepth(image, { onProgress: (got) => note(`Getting the depth model, first time only: ${Math.round(got / 1e6)} of 27 MB`) });
        page.scene = { image, depth, focus: [0.5, 0.42] };
      }
      await stage.load(page.id, page.scene);
      pages.push(page);
    } catch (error) { console.error(error); trouble = `${file.name} did not work. Images need to be JPG, PNG or WebP, and videos need to come from the depth-map command.`; }
  }
  adding = false;
  $('addText').textContent = 'Add images';
  if (pages.length > first) { links(); await open(first); }
  if (trouble) note(trouble);
}
$('add').onchange = (e) => { const files = [...e.target.files]; e.target.value = ''; add(files); };
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => { e.preventDefault(); add([...e.dataTransfer.files]); });

/* ---- Start ---- */
links();
sync();
await open(0);
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) timer = setTimeout(next, 900);
window.stage = stage; // to try things in the console: stage.set({ blur: 90 })
