/**
 * The loading screen of the demo. A 32 pixel copy of the first picture is there at once, out of focus. When the picture
 * itself arrives, a lens pulls the focus through its depth map: the nearest thing is sharp first, the horizon last.
 * Then the still opens to the place where the picture lives on the page.
 */
const VERTEX = `#version 300 es
uniform vec4 box; out vec2 uv;
void main() { uv = vec2(gl_VertexID & 1, gl_VertexID >> 1); vec2 p = box.xy + uv * box.zw; gl_Position = vec4(p * vec2(2., -2.) + vec2(-1., 1.), 0., 1.); }`;
const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D photo, map; uniform vec4 crop; uniform vec2 pixels, texels; uniform float open, plane, all, pale, zoom; uniform vec3 paper;
in vec2 uv; out vec4 color;
vec2 place(vec2 p) { return crop.xy + clamp(p, 0., 1.) * crop.zw; }
void main() {
  vec2 p = (uv - .5) * zoom + .5;
  float d = texture(map, place(p)).r;
  float wide = min(pixels.x, pixels.y) * .085;
  float soft = max(all, open * smoothstep(.04, .75, abs(d - plane)));
  float r = soft * wide;
  if (r < .6 && all == 0.) { color = vec4(mix(texture(photo, place(p)).rgb, paper, pale), 1.); return; }  // sharp: nothing to do
  vec3 sum = vec3(0.); float weight = 0.;
  float lod = max(0., log2(max(1., r * texels.x * crop.z / pixels.x * .42)));
  for (int i = 0; i < 56; i++) {                                  // a round lens: points on a sunflower
    float k = (float(i) + .5) / 56., a = float(i) * 2.39996;
    vec2 q = p + vec2(cos(a), sin(a)) * sqrt(k) * r / pixels;
    float e = texture(map, place(q)).r;
    // something sharp and near does not bleed into the soft part behind it
    float w = mix(1., max(all, open * smoothstep(.04, .75, abs(e - plane))) / max(soft, .001), step(d + .06, e) * (1. - all));
    vec3 c = textureLod(photo, place(q), lod).rgb;
    w = clamp(w, .02, 1.) * (1. + 2. * soft * pow(max(c.r, max(c.g, c.b)), 6.));  // bright points stay bright, as in a lens
    sum += c * w; weight += w;
  }
  color = vec4(mix(sum / weight, paper, pale), 1.);
}`;

const root = document.documentElement;
const step01 = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const ease = (t) => (t < 0.5 ? 8 * t ** 4 : 1 - (2 - 2 * t) ** 4 / 2);
const PAPER = [239, 241, 242];
const picture = (src) => new Promise((resolve, reject) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => resolve(i); i.onerror = reject; i.src = src; });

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

  let goal = 0; // what has arrived
  let shown = 0; // what the screen says, which follows at a steady pace
  let sharp = false; // the real picture is here, not only the small copy
  let failed = false;
  let opening = -1;
  let full;
  let opened;
  let frame = 0;
  let size = [1, 1];
  let last = performance.now();

  const gl = canvas.getContext('webgl2', { antialias: false, alpha: true });
  let at = null;
  if (gl) {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.useProgram(program);
      at = Object.fromEntries(['box', 'photo', 'map', 'crop', 'pixels', 'texels', 'open', 'plane', 'all', 'pale', 'zoom', 'paper'].map((n) => [n, gl.getUniformLocation(program, n)]));
      gl.uniform1i(at.map, 1);
      gl.uniform3fv(at.paper, PAPER.map((v) => v / 255));
      for (const unit of [0, 1]) { // grey until something is here
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(unit ? [0, 0, 0, 255] : [...PAPER, 255]));
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        gl.generateMipmap(gl.TEXTURE_2D);
      }
    } else console.warn('loader:', gl.getProgramInfoLog(program));
  }
  const upload = (unit, source) => {
    if (!at) return;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
  };

  picture(image.replace(/\.(\w+)(\?.*)?$/, '.tiny.jpg')).then((tiny) => {
    if (!sharp) { size = [tiny.naturalWidth, tiny.naturalHeight]; upload(0, tiny); }
    // the light of the picture falls on the paper, as it does on the page
    const c = Object.assign(document.createElement('canvas'), { width: 1, height: 2 });
    const x = c.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingQuality = 'high';
    x.drawImage(tiny, 0, 0, 1, 2);
    const tone = (y) => { const d = x.getImageData(0, y, 1, 1).data; const most = Math.max(d[0], d[1], d[2], 1); return `rgb(${[0, 1, 2].map((i) => Math.round((d[i] / most) * 235 * 0.42 + PAPER[i] * 0.58))})`; };
    box.style.background = `linear-gradient(rgb(${PAPER}) 45%, ${tone(1)} 82%, ${tone(0)})`;
  }, () => {});
  Promise.all([picture(image), picture(depth)]).then(([photo, map]) => {
    size = [photo.naturalWidth, photo.naturalHeight];
    upload(0, photo);
    upload(1, map);
    sharp = true;
  }, () => { failed = true; });

  function draw(progress) {
    const [w, h] = [innerWidth, innerHeight];
    const dpr = Math.min(2, devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const [a, b] = [still(), place()];
    const t = ease(progress);
    const r = ['x', 'y', 'width', 'height'].map((k) => a[k] + (b[k] - a[k]) * t);
    track.style.width = `${a.width}px`;
    track.style.transform = `translate(${a.x}px, ${a.y + a.height + 12}px)`;
    if (!at) return;
    const shape = r[2] / r[3];
    const own = size[0] / size[1];
    const part = own > shape ? [shape / own, 1] : [1, own / shape];
    const p = shown;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform4f(at.box, r[0] / w, r[1] / h, r[2] / w, r[3] / h);
    gl.uniform4f(at.crop, (1 - part[0]) * focus[0], (1 - part[1]) * focus[1], ...part);
    gl.uniform2f(at.pixels, r[2] * dpr, r[3] * dpr);
    gl.uniform2f(at.texels, ...size);
    // The whole still is soft, then the lens finds the nearest thing, moves back to the horizon, and closes.
    gl.uniform1f(at.all, calm ? (sharp ? 0 : 1) : 1 - step01(0.12, 0.42, p));
    gl.uniform1f(at.plane, 1 - step01(0.42, 0.86, p));
    gl.uniform1f(at.open, calm ? 0 : 1 - step01(0.74, 1, p));
    gl.uniform1f(at.pale, 0.5 * (1 - step01(0, 0.5, p)));
    gl.uniform1f(at.zoom, calm ? 1 : 0.94 + 0.06 * step01(0, 1, p));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  function step(now) {
    frame = requestAnimationFrame(step);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const limit = sharp || failed ? goal : Math.min(goal, 0.12); // no focus without a picture to focus on
    const pace = seen ? 1.1 : 2.6; // seconds from 0 to 100 when everything is here already
    shown = Math.min(limit, shown + Math.min(dt / pace, (limit - shown) * dt * 6 + dt * 0.1));
    if (limit - shown < 1e-4) shown = limit;
    track.style.setProperty('--p', shown);
    const text = String(Math.round(shown * 100));
    if (number.textContent !== text) number.textContent = text;
    if (shown >= 1 && full) { full(); full = null; }
    const progress = opening < 0 ? 0 : Math.min(1, (now - opening) / (seen ? 900 : 1250));
    draw(progress);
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
      if (!calm && at && !failed) await new Promise((done) => { opened = done; opening = performance.now(); });
    },
    /** Fade away over whatever is behind. */
    leave(duration = 600) {
      root.classList.remove('loading');
      const gone = () => { cancelAnimationFrame(frame); gl?.getExtension('WEBGL_lose_context')?.loseContext(); box.remove(); };
      box.style.pointerEvents = 'none';
      return box.animate([{ opacity: 1 }, { opacity: 0 }], { duration, easing: 'ease-in-out', fill: 'forwards' }).finished.then(gone, gone);
    },
    /** Something is missing: say so and stay. */
    fail(text) { words.className = 'trouble'; words.textContent = text; },
  };
}
