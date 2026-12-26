/*
 * The end of every page. It shows the page's own picture, which is still there behind the page, and scrolling plays the
 * effect on it. The words are part of the picture: they stand at a depth, so whatever is nearer covers them.
 */
const LAST = 0.2; // how far into the effect the end of the page is
const phone = matchMedia('(max-width: 700px)');
const calm = matchMedia('(prefers-reduced-motion: reduce)');

// For each picture: how deep the words stand (0 far, 1 near) and where their middle is, from the top.
export const PLACES = {
  curve: [0.58, 0.55],
  steel: [0.75, 0.5],
  'cat-mobile': [0.79, 0.5],
  'horse-mobile': [0.6, 0.6],
  'rider-mobile': [0.6, 0.5],
};
const place = (id) => PLACES[/([\w-]+)\.\w+ /.exec(`${id} `)?.[1].replace(/-4k$/, '')] ?? [0.5, 0.55];

let pages;
let end;
let sheet;
let words = null; // the layer in the picture now, with what it was made for
let own = false; // the last click was in the footer
let busy = false;
let seen = '';

/** The words, as large as the screen allows: one line, or two on a phone. */
function write(width, height, middle) {
  const ratio = Math.min(devicePixelRatio || 1, 2, 2560 / Math.max(width, height));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(width * ratio), height: Math.round(height * ratio) });
  const x = canvas.getContext('2d');
  const lines = width < height ? ['Depth', 'map'] : ['Depth map'];
  const tight = -0.075;
  x.fillStyle = '#fff';
  x.font = '500 100px "Host Grotesk", Helvetica, Arial, sans-serif';
  const long = Math.max(...lines.map((line) => x.measureText(line).width / 100 + tight * (line.length - 1)));
  const size = Math.min((canvas.width * 0.955) / long, canvas.height * 0.5);
  x.font = x.font.replace('100px', `${size}px`);
  lines.forEach((line, row) => {
    const wide = x.measureText(line).width + tight * size * (line.length - 1);
    const left = lines.length > 1 && row === 0 ? canvas.width * 0.0225 : lines.length > 1 ? canvas.width * 0.9775 - wide : (canvas.width - wide) / 2;
    const base = canvas.height * middle + size * (0.35 + 0.8 * (row - (lines.length - 1) / 2));
    // letter by letter, because Safari cannot space letters on a canvas
    for (let i = 0; i < line.length; i++) x.fillText(line[i], left + x.measureText(line.slice(0, i + 1)).width - x.measureText(line[i]).width + tight * size * i, base);
  });
  return canvas;
}

function layer(on) {
  const { stage } = pages;
  const key = on ? `${stage.current} ${innerWidth} ${innerHeight}` : null;
  if (key === (words?.key ?? null)) return;
  if (!on) { words = null; stage.setLayer(null); return; }
  const [depth, middle] = place(stage.current);
  words = { key };
  stage.setLayer({ picture: write(stage.canvas.offsetWidth, stage.canvas.offsetHeight, middle), depth });
}

function update() {
  if (busy || pages.running || pages.stage.running || pages.stage.current === null) return;
  const { stage } = pages;
  const high = innerHeight;
  const top = end.getBoundingClientRect().top;
  const now = `${top.toFixed(1)} ${innerWidth} ${high} ${stage.current}`;
  if (now === seen) return;
  seen = now;
  const open = top < high - 1;
  sheet.style.clipPath = `inset(${Math.max(0, Math.min(high, top))}px 0 0)`;
  layer(open);
  // The colours start when half of the picture is free. The page itself stays sharp meanwhile.
  const room = end.offsetHeight - high + high * 0.5;
  const at = calm.matches || !open ? 0 : LAST * Math.min(1, Math.max(0, (high * 0.5 - top) / room));
  if (Math.abs(at - stage.progress) < 1e-4) return;
  stage.setContent(null);
  stage.seek(stage.current, stage.current, at);
  if (at === 0) stage.setContent(pages.container);
}

/** Leaving the page. From the footer the effect carries on from where scrolling brought it, with the words in it. */
export function leave() {
  busy = true;
  document.documentElement.classList.add('leaves');
  if (own) return;
  layer(false);
}

/** The new page is in place, at the cut. */
export function arrive() {
  if (!pages) return;
  layer(false);
  own = busy = false;
  seen = '';
  sheet.style.clipPath = '';
  document.documentElement.classList.remove('leaves');
}

export function footer(site) {
  pages = site;
  end = document.querySelector('.end');
  sheet = end.querySelector('.sheet');
  const root = document.documentElement.classList;
  root.add('live');
  root.toggle('webgl', pages.stage.supported);
  const moves = () => root.toggle('moves', !calm.matches && pages.stage.supported);
  moves();
  calm.addEventListener('change', moves);
  document.body.append(sheet); // out of the scrolling page, so it can stand still
  const up = sheet.querySelector('.up');
  up.hidden = false;
  up.onclick = () => scrollTo({ top: 0, behavior: calm.matches ? 'instant' : 'smooth' });
  addEventListener('click', (event) => { own = sheet.contains(event.target); }, true);
  // With the keyboard, the footer opens when one of its links is reached.
  sheet.addEventListener('focusin', (event) => { if (event.target.matches(':focus-visible')) scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }); });
  let frame = 0;
  const loop = () => { update(); frame = requestAnimationFrame(loop); };
  new IntersectionObserver(([{ isIntersecting }]) => {
    cancelAnimationFrame(frame);
    if (isIntersecting) loop(); else update();
  }).observe(end);
  // The words are drawn with the page's font, so wait for it.
  document.fonts.load('500 100px "Host Grotesk"', 'Depth map').then(() => { if (words) { words = null; seen = ''; } }).catch(() => {});
}
