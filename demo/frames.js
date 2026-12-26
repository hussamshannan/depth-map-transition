/*
 * The end of the demo: the whole transition in one picture. It is cut into 47 strips, one for every frame, so it runs
 * from the first picture on the left, through the colours, to the next picture on the right. The strips come from the
 * running effect, so they show the settings of the Tweak panel. Move over it to see one whole frame.
 */
const $ = (id) => document.getElementById(id);
const COUNT = 47;

/** `pair` loads two pictures and returns their names on the stage. `rest` puts the stage back to what it showed. */
export function frames({ stage, pair, rest, start }) {
  const section = $('end');
  const strip = $('strip');
  const pen = strip.getContext('2d');
  const range = $('strip-range');
  let names = null;
  let sheet = null; // the finished picture, to come back to after looking at one frame
  let frame = 0;
  let shown = null; // the one frame being looked at
  let open = false;

  function fit() {
    const ratio = Math.min(2, devicePixelRatio || 1);
    strip.width = Math.max(1, Math.round(strip.clientWidth * ratio));
    strip.height = Math.max(1, Math.round(strip.clientHeight * ratio));
  }
  /** Draw a part of one frame, from x to x + width, both 0 to 1. */
  function draw(index, x, width) {
    stage.seek(names[0], names[1], index / (COUNT - 1));
    const from = stage.canvas;
    const scale = Math.min(from.width / strip.width, from.height / strip.height);
    const [w, h] = [strip.width * scale, strip.height * scale];
    const [left, top] = [(from.width - w) / 2, (from.height - h) * 0.56];
    const at = Math.round(x * strip.width);
    const wide = Math.round((x + width) * strip.width) - at;
    pen.drawImage(from, left + at * scale, top, wide * scale, h, at, 0, wide, strip.height);
  }
  function label(index) {
    const { seconds } = stage.get();
    const whole = index === null;
    section.classList.toggle('one', !whole);
    section.style.setProperty('--at', whole ? 0 : index / (COUNT - 1));
    $('strip-now').textContent = whole ? '' : `Frame ${index + 1}, ${((index / COUNT) * seconds).toFixed(2)} s`;
    $('strip-now').style.setProperty('--at', whole ? 0 : index / (COUNT - 1));
    range.setAttribute('aria-valuetext', whole ? 'All frames' : `Frame ${index + 1} of ${COUNT}`);
    $('strip-cut').textContent = `${((17 / COUNT) * seconds).toFixed(2)} s`;
    $('strip-end').textContent = `${seconds.toFixed(2)} s`;
  }
  /** One strip with every screen refresh, so the picture builds up from left to right. */
  async function build() {
    sheet = shown = null;
    names = await pair();
    if (!open) return;
    fit();
    label(null);
    let next = 0;
    const step = () => {
      if (!open) return;
      draw(next, next / COUNT, 1 / COUNT);
      next++;
      rest();
      if (next < COUNT) { frame = requestAnimationFrame(step); return; }
      sheet = document.createElement('canvas');
      sheet.width = strip.width;
      sheet.height = strip.height;
      sheet.getContext('2d').drawImage(strip, 0, 0);
    };
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(step);
  }
  function look(index) {
    if (!sheet || index === shown) return;
    shown = index;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (!open) return;
      if (index === null) { pen.drawImage(sheet, 0, 0); rest(); } // the stage is out of sight until then
      else draw(index, 0, 1);
      label(index);
    });
  }

  function show(on) {
    if (on === open) return;
    open = on;
    document.body.classList.toggle('ended', on);
    section.inert = !on;
    document.querySelectorAll('header, footer, #ruler, #film, #panel').forEach((part) => { part.inert = on; });
    $('frames').setAttribute('aria-expanded', on);
    cancelAnimationFrame(frame);
    if (on) void build(); else { rest(); label(null); }
  }

  const box = strip.parentElement;
  const place = (event) => {
    const { left, width } = strip.getBoundingClientRect();
    return Math.min(COUNT - 1, Math.max(0, Math.floor(((event.clientX - left) / width) * COUNT)));
  };
  box.addEventListener('pointermove', (event) => look(place(event)));
  box.addEventListener('pointerdown', (event) => look(place(event)));
  for (const name of ['pointerleave', 'pointercancel']) box.addEventListener(name, () => look(null));
  box.addEventListener('pointerup', (event) => { if (event.pointerType !== 'mouse') look(null); });
  range.addEventListener('keydown', () => requestAnimationFrame(() => look(+range.value - 1)));
  range.addEventListener('blur', () => look(null));
  let timer = 0;
  addEventListener('resize', () => { clearTimeout(timer); if (open) timer = setTimeout(build, 200); });
  $('end-start').onclick = () => { show(false); start(); };
  $('end-close').onclick = () => show(false);

  // A swipe down closes it, a swipe on the picture looks at its frames
  let down = null;
  section.addEventListener('touchstart', (event) => { down = box.contains(event.target) ? null : event.touches[0].clientY; }, { passive: true });
  section.addEventListener('touchmove', (event) => { if (down !== null && event.touches[0].clientY - down > 60) { down = null; show(false); } }, { passive: true });

  section.inert = true;
  return { show, get open() { return open; } };
}
