import { CUT, DepthTransition } from '../dist/index.js';

/**
 * The loading screen of the demo: the effect itself, played as slowly as the files arrive. The depth map is small and
 * comes first, so the still begins as a pale relief of it. Colour takes the foreground, then the background, and the
 * picture comes out of the colours, the horizon first. At the end the still opens to its place on the page.
 */
const PAPER = [239, 241, 242];
const root = document.documentElement;
const ease = (t) => (t < 0.5 ? 8 * t ** 4 : 1 - (2 - 2 * t) ** 4 / 2);
const picture = (src) => new Promise((resolve, reject) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => resolve(i); i.onerror = reject; i.src = src; });

/** The depth map as a relief on the page's paper: what is near is dark, what is far is almost the paper itself. */
function relief(map) {
  const c = Object.assign(document.createElement('canvas'), { width: map.naturalWidth, height: map.naturalHeight });
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(map, 0, 0);
  const image = x.getImageData(0, 0, c.width, c.height);
  const { data } = image;
  const near = [96, 106, 112];
  const far = [226, 229, 231];
  for (let i = 0; i < data.length; i += 4) {
    const d = data[i] / 255;
    const line = Math.abs(((d * 14) % 1) - 0.5) > 0.44 && d > 0.2 ? 0.9 : 1; // contour lines, as on a map
    for (let k = 0; k < 3; k++) data[i + k] = (far[k] + (near[k] - far[k]) * d ** 0.8) * line;
  }
  x.putImageData(image, 0, 0);
  return c;
}

/**
 * image, depth: addresses of the first picture and its map. focus: the point the picture keeps in view.
 * still(), place(): where the still sits while loading and where it opens to, as { x, y, width, height } in CSS pixels.
 */
export function loading({ image, depth, focus = [0.5, 0.5], still, place }) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let seen = false;
  try { seen = sessionStorage.getItem('loader') === 'seen'; sessionStorage.setItem('loader', 'seen'); } catch { /* storage can be blocked */ }
  const box = document.createElement('div');
  box.id = 'loader';
  box.innerHTML = '<canvas aria-hidden="true"></canvas><div class="track" aria-hidden="true"><i></i><b>0</b></div><p role="status">Loading</p>';
  document.body.append(box);
  const [canvas, track, words] = box.children;
  const number = track.lastChild;
  const resize = () => { const { width, height } = place(); canvas.style.width = `${width}px`; canvas.style.height = `${height}px`; };
  resize();
  addEventListener('resize', resize);
  const stage = new DepthTransition(canvas, { maxPixelRatio: 2, respectReducedMotion: false });
  // a small still: less blur and a smaller step in size keep the shapes readable while the colours pass
  stage.set({ blur: 16, zoom: 0.08 });

  let goal = 0; // what has arrived
  let shown = 0; // what the screen says, which follows at a steady pace
  let mapped = 0; // when the relief appeared
  let here = false; // the picture is ready to come out
  let failed = false;
  let opening = -1;
  let full;
  let opened;
  let frame = 0;
  let last = performance.now();

  picture(image.replace(/(-4k)?\.(\w+)(\?.*)?$/, '.tiny.jpg')).then((tiny) => {
    // the light of the picture falls on the paper, as it does on the page
    const c = Object.assign(document.createElement('canvas'), { width: 1, height: 2 });
    const x = c.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingQuality = 'high';
    x.drawImage(tiny, 0, 0, 1, 2);
    const tone = (y) => { const d = x.getImageData(0, y, 1, 1).data; const most = Math.max(d[0], d[1], d[2], 1); return `rgb(${[0, 1, 2].map((i) => Math.round((d[i] / most) * 235 * 0.32 + PAPER[i] * 0.68))})`; };
    box.style.background = `linear-gradient(rgb(${PAPER}) 45%, ${tone(1)} 82%, ${tone(0)})`;
  }, () => {});
  const map = picture(depth);
  map.then(async (m) => {
    if (!calm) {
      await stage.load('relief', { image: relief(m), depth: m, focus });
      stage.show('relief');
      mapped = performance.now();
      box.classList.add('standing');
    }
    await stage.load('photo', { image: await picture(image), depth: m, focus });
    if (calm) { stage.show('photo'); box.classList.add('standing'); }
    here = true;
  }).catch(() => { failed = true; });

  /** Where in the effect we are when the count is at p. Each half gets its share of the ruler. */
  function moment(p, now) {
    if (p < 0.08) return 0;
    if (p < 0.46) return ((p - 0.08) / 0.38) * CUT * 0.995;
    if (!here) return CUT * (0.97 + 0.02 * Math.sin(now / 500)); // covered, and the colours stay alive
    return CUT + (1 - CUT) * ((p - 0.46) / 0.54) ** 1.9; // the effect is quick to clear, a count is not
  }
  const say = (text) => { if (words.textContent !== text) words.textContent = text; };

  function draw(progress, now) {
    const [a, b] = [still(), place()];
    const t = ease(progress);
    const [x, y, width, height] = ['x', 'y', 'width', 'height'].map((k) => a[k] + (b[k] - a[k]) * t);
    track.style.width = `${a.width}px`;
    track.style.transform = `translate(${a.x}px, ${a.y + a.height + 12}px)`;
    if (!words.className) words.style.transform = `translate(${a.x}px, ${a.y - 28}px)`;
    canvas.style.transform = `translate(${x}px, ${y}px) scale(${width / b.width}, ${height / b.height})`;
    stage.setShape({ width, height, focus });
    if (stage.current === null) return;
    if (calm || progress > 0 || shown >= 1) { if (stage.has('photo')) stage.show('photo'); return; }
    const p = moment(shown, now);
    if (p <= 0) stage.show('relief');
    else stage.seek('relief', here ? 'photo' : 'relief', p);
    say(p <= 0 ? 'Reading the depth' : p < CUT * 0.45 ? 'Foreground' : p < CUT ? 'Background' : 'Picture');
  }

  function step(now) {
    frame = requestAnimationFrame(step);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const limit = here || failed ? goal : Math.min(goal, mapped ? 0.46 : 0.04);
    const ready = calm || failed || (mapped && now - mapped > (seen ? 120 : 450)); // the relief is seen before it is painted
    const pace = seen ? 1.2 : 3; // seconds from 0 to 100 when everything is here already
    if (ready || !mapped) shown = Math.min(limit, shown + Math.min(dt / pace, (limit - shown) * dt * 6 + dt * 0.1));
    if (limit - shown < 1e-4) shown = Math.max(shown, limit);
    track.style.setProperty('--p', shown);
    const text = String(Math.round(shown * 100));
    if (number.textContent !== text) number.textContent = text;
    const progress = opening < 0 ? 0 : Math.min(1, (now - opening) / (seen ? 900 : 1250));
    draw(progress, now);
    if (shown >= 1 && full) { full(); full = null; }
    if (progress === 1 && opened) { opened(); opened = null; }
  }
  requestAnimationFrame(step);

  return {
    /** Say how much is here, 0 to 1. */
    set(part) { goal = Math.max(goal, part); },
    /** Count to 100 and open the still. After this the page can take over. */
    async finish() {
      goal = 1;
      await new Promise((done) => { full = done; });
      box.classList.add('opening');
      if (!calm && !failed) await new Promise((done) => { opened = done; opening = performance.now(); });
    },
    /** Fade away over whatever is behind. */
    leave(duration = 600) {
      root.classList.remove('loading');
      const gone = () => {
        cancelAnimationFrame(frame);
        removeEventListener('resize', resize);
        stage.destroy();
        canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
        box.remove();
      };
      box.style.pointerEvents = 'none';
      return box.animate([{ opacity: 1 }, { opacity: 0 }], { duration, easing: 'ease-in-out', fill: 'forwards' }).finished.then(gone, gone);
    },
    /** Something is missing: say so and stay. */
    fail(text) { words.className = 'trouble'; words.textContent = text; },
  };
}
