import { CUT, DEFAULTS, DepthTransition, PALETTES } from '../dist/index.js';
import { estimateDepth } from '../dist/depth.js';

const $ = (id) => document.getElementById(id);
const note = (text) => { $('note').textContent = text; };

/* ---- Pages: one scene each ---- */
const pages = [
  { id: 'coast', name: 'Coast', title: 'Leave the shore', by: 'Anubhav Saxena', scene: { image: 'media/coast.jpg', depth: 'media/coast.depth.jpg', focus: [0.72, 0.5] } },
  { id: 'road', name: 'Road', title: 'Two on the road', by: 'Alexandros Giannakakis', scene: { image: 'media/road.jpg', depth: 'media/road.depth.jpg', focus: [0.42, 0.5] } },
  { id: 'tide', name: 'Tide', title: 'Wait for the tide', by: 'Joshua Earle', scene: { image: 'media/tide.jpg', depth: 'media/tide.depth.jpg', focus: [0.47, 0.5] } },
];
const stage = new DepthTransition($('stage'), { content: $('page') });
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
  return stage.go(pages[i].id, { onCut: () => render(i), onFrame: (p) => { $('scrub').value = p; } });
}
const next = () => open((shown() + 1) % pages.length);

/* ---- Slider ---- */
function seek(progress) {
  stage.seek(pages[from].id, pages[to].id, progress);
  render(progress < CUT ? from : to);
  $('scrub').value = progress;
}
$('scrub').oninput = (e) => { clearTimeout(timer); seek(+e.target.value); };
$('stage').onclick = $('next').onclick = next;
addEventListener('keydown', (e) => {
  if (/^(INPUT|SELECT)$/.test(e.target.tagName)) return;
  if (e.key === 'ArrowRight') next();
  if (e.key === 'ArrowLeft') open((shown() + pages.length - 1) % pages.length);
});

/* ---- Settings: name, label, min, max, step, the moment that shows it best ---- */
const ROWS = [
  ['seconds', 'Length in seconds', 0.6, 4, 0.01, 0.25], ['blur', 'Blur at the cut', 0, 150, 1, 0.37], ['zoom', 'Zoom at the cut', 0, 0.8, 0.01, 0.37],
  ['depthCurve', 'Depth curve', 0.3, 2.5, 0.05, 0.47], ['softness', 'Edge softness', 0.01, 0.8, 0.01, 0.2],
  ['bands', 'Colour bands', 0.4, 10, 0.1, 0.2], ['color', 'Colour strength', 0, 1, 0.01, 0.2],
  ['ring', 'Ring strength', 0, 1, 0.01, 0.48], ['ringWidth', 'Ring width', 40, 700, 1, 0.48], ['markSpacing', 'Mark spacing', 18, 140, 1, 0.48],
];
let timer = 0;
let mark = 'bar';
let logo = null;
$('rows').innerHTML = ROWS.map(([k, label, min, max, step]) => `<div class="row"><label for="s-${k}">${label}</label><output id="o-${k}"></output><input type="range" id="s-${k}" min="${min}" max="${max}" step="${step}"></div>`).join('');
$('palette').innerHTML = Object.keys(PALETTES).map((name) => `<option>${name}</option>`).join('');

function sync() {
  const s = stage.get();
  for (const [k, , , , step] of ROWS) { $('s-' + k).value = s[k]; $('o-' + k).textContent = s[k].toFixed(step < 0.1 ? 2 : step < 1 ? 1 : 0); }
  $('reverse').checked = s.reverse;
  $('palette').value = Object.keys(PALETTES).find((name) => PALETTES[name].join() === s.palette.join());
  $('mark').value = mark;
}
/** Hold on the most telling moment while a control moves, then play it through. */
async function changed(settings, moment, replay) {
  stage.set(settings);
  sync();
  clearTimeout(timer);
  await Promise.all([from, to].map((i) => stage.load(pages[i].id, pages[i].scene)));
  seek(moment);
  if (replay) timer = setTimeout(() => { stage.show(pages[from].id); render(from); open(to); }, 450);
}
for (const [k, , , , , moment] of ROWS) {
  $('s-' + k).oninput = (e) => changed({ [k]: +e.target.value }, moment, false);
  $('s-' + k).onchange = (e) => changed({ [k]: +e.target.value }, moment, true);
}
$('reverse').onchange = (e) => changed({ reverse: e.target.checked }, 0.2, true);
$('palette').onchange = (e) => changed({ palette: PALETTES[e.target.value] }, 0.2, true);
$('mark').onchange = (e) => { mark = e.target.value; stage.setMark(mark === 'logo' ? logo : mark); changed({}, 0.48, true); };
$('logo').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try { logo = await createImageBitmap(file); } catch { note('That file is not a picture this browser can read.'); return; }
  $('mark').options[3].disabled = false;
  mark = 'logo';
  stage.setMark(logo);
  changed({}, 0.48, true);
};
$('reset').onclick = () => { mark = 'bar'; stage.setMark(mark); changed({ ...DEFAULTS }, 0.2, true); };
$('copy').onclick = async (e) => {
  const button = e.currentTarget;
  const s = stage.get();
  const different = Object.fromEntries(Object.entries(s).filter(([k, v]) => String(v) !== String(DEFAULTS[k])));
  try { await navigator.clipboard.writeText(JSON.stringify(different, null, 2)); button.textContent = 'Copied'; } catch { button.textContent = 'Copy was blocked'; }
  setTimeout(() => { button.textContent = 'Copy settings'; }, 1500);
};
$('tweak').onclick = () => { const show = $('panel').hidden; $('panel').hidden = !show; $('tweak').setAttribute('aria-expanded', show); };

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
