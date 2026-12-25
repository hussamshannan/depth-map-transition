/**
 * The loading screen of the demo. The depth map of the first picture is small, so it is here long before the picture.
 * It stands in space as a relief of small bars, the mark of the effect, and turns with the pointer. Colour moves
 * through it from near to far as the files arrive. At the end it lies flat where the picture is going to be.
 */
const VERTEX = `#version 300 es
precision highp float;
uniform sampler2D map; uniform vec4 crop; uniform ivec2 grid; uniform vec2 screen, size, from, to, pointer, turn;
uniform float age, time, load, land, rest, dpr, touch; uniform vec3 colors[6];
out vec4 ink; flat out vec2 bar;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  vec2 cell = vec2(gl_VertexID % grid.x, gl_VertexID / grid.x);
  vec2 uv = (cell + .5) / vec2(grid);
  float d = textureLod(map, crop.xy + uv * crop.zw, 0.).r;
  float deep = min(size.x, size.y) * .62, up = 1. - land;
  float a = hash(cell), b = hash(cell + 17.), c = hash(cell + 71.);
  float here = clamp((age - a * .4 - length(uv - .5) * .5) / .8, 0., 1.);
  here = 1. - pow(1. - here, 3.);
  float scale = mix(rest, 1., land);
  vec2 center = mix(from, to, land);
  vec3 q = vec3((uv - .5) * size, (d - .4) * deep);
  float front = 1.08 - load * 1.16;                              // colour arrives at the nearest parts first
  float wave = exp(-pow((d - front) * 11., 2.)) * smoothstep(0., .04, load) * (1. - smoothstep(.96, 1., load));
  float near = exp(-dot(q.xy - (pointer - center) / scale, q.xy - (pointer - center) / scale) / pow(min(size.x, size.y) * .17, 2.)) * touch;
  q.z += deep * (wave * .16 + near * .3 + sin(q.x * .011 + time * 1.3) * cos(q.y * .009 - time) * .02);
  q += (1. - here) * vec3((b - .5) * size.x * .5, (c - .5) * size.y * .5, -max(size.x, size.y) * (.4 + a));
  q.z *= up;
  vec2 r = turn * up;
  q.xz = mat2(cos(r.x), sin(r.x), -sin(r.x), cos(r.x)) * q.xz;
  q.yz = mat2(cos(r.y), sin(r.y), -sin(r.y), cos(r.y)) * q.yz;
  float far = max(size.x, size.y) * 1.5, p = far / max(far - q.z, far * .25);
  vec2 at = center + q.xy * scale * p;
  gl_Position = vec4(at / screen * vec2(2., -2.) + vec2(-1., 1.), clamp(-q.z / far * .5, -.99, .99), 1.);
  gl_PointSize = size.x / float(grid.x) * scale * p * mix(1. + wave * .5 + near * .35, 1.5, land) * dpr;
  float lit = smoothstep(front - .05, front + .02, d);
  float hue = fract(d * .9 - time * .07) * 6.; int i = int(hue);
  vec3 tint = mix(colors[i % 6], colors[(i + 1) % 6], fract(hue));
  vec3 grey = vec3(.34 + .6 * d);
  tint = mix(tint, vec3(1.), wave * .55);                         // the front itself is almost white
  float solid = mix(mix(.34, 1., max(smoothstep(.02, .16, d), lit * .75)), 1., land);
  ink = vec4(mix(grey, tint, lit) * solid * here, 1.);
  bar = mix(vec2(.2 + .1 * lit, .46), vec2(.5), smoothstep(.2, 1., land));
}`;
const FRAGMENT = `#version 300 es
precision mediump float; in vec4 ink; flat in vec2 bar; out vec4 color;
void main() { vec2 p = abs(gl_PointCoord - .5); if (p.x > bar.x || p.y > bar.y) discard; color = ink; }`;

const root = document.documentElement;
const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/**
 * depth: address of the depth map. focus: the point the picture keeps in view. palette: six colours.
 * place(): where the picture is going to be, as { x, y, width, height } in CSS pixels.
 */
export function loading({ depth, focus = [0.5, 0.5], palette, place }) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let seen = false;
  try { seen = sessionStorage.getItem('loader') === 'seen'; sessionStorage.setItem('loader', 'seen'); } catch { /* storage can be blocked */ }
  const box = document.createElement('div');
  box.id = 'loader';
  box.innerHTML = '<canvas aria-hidden="true"></canvas><p role="status">Loading</p><div class="track" aria-hidden="true"><b>0</b></div>';
  document.body.append(box);
  const [canvas, , track] = box.children;
  const number = track.firstChild;

  let goal = 0; // what has arrived
  let shown = 0; // what the screen says, which follows at a steady pace
  let land = -1; // the time the landing began
  let full; // called when the count reaches 100
  let landed; // called when the relief lies flat
  let frame = 0;
  let gl = null;
  let at = {};
  let image = null;
  let born = 0;
  let last = performance.now();
  const begin = last;
  const pull = { x: 0, y: 0, px: innerWidth / 2, py: innerHeight / 2, touch: 0, on: 0 };
  const turn = { x: 0.5, y: -0.1 };
  const move = (e) => { pull.px = e.clientX; pull.py = e.clientY; pull.x = e.clientX / innerWidth - 0.5; pull.y = e.clientY / innerHeight - 0.5; pull.on = 1; };
  const leave = (e) => { if (e.pointerType !== 'mouse') pull.on = 0; };
  addEventListener('pointermove', move);
  addEventListener('pointerdown', move);
  addEventListener('pointerup', leave);
  addEventListener('pointercancel', leave);

  function start() {
    gl = canvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true });
    if (!gl) return;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.warn('loader:', gl.getProgramInfoLog(program)); gl = null; return; }
    gl.useProgram(program);
    at = new Proxy({}, { get: (known, name) => (known[name] ??= gl.getUniformLocation(program, name)) });
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.uniform3fv(at['colors[0]'], palette.flatMap(rgb));
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    born = performance.now();
  }

  function draw(now, landing) {
    const [w, h] = [innerWidth, innerHeight];
    const dpr = Math.min(2, devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const { x, y, width, height } = place();
    const count = Math.min(30000, Math.max(9000, (w * h) / 38));
    const cell = Math.sqrt((width * height) / count);
    const grid = [Math.ceil(width / cell), Math.ceil(height / cell)];
    const [iw, ih] = [image.naturalWidth, image.naturalHeight];
    // a video's depth map is stretched back to the shape of the picture by the crop below, as every map is
    const seenPart = (iw / ih) > (width / height) ? [(width / height) / (iw / ih), 1] : [1, (iw / ih) / (width / height)];
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform4f(at.crop, (1 - seenPart[0]) * focus[0], (1 - seenPart[1]) * focus[1], ...seenPart);
    gl.uniform2i(at.grid, ...grid);
    gl.uniform2f(at.screen, w, h);
    gl.uniform2f(at.size, width, height);
    gl.uniform2f(at.from, w / 2, h * (w < 700 ? 0.45 : 0.42));
    gl.uniform2f(at.to, x + width / 2, y + height / 2);
    gl.uniform2f(at.pointer, pull.px, pull.py);
    gl.uniform2f(at.turn, turn.x, turn.y);
    gl.uniform1f(at.age, (now - born) / 1000 * (seen ? 1.8 : 1));
    gl.uniform1f(at.time, (now - begin) / 1000);
    gl.uniform1f(at.load, shown);
    gl.uniform1f(at.land, landing);
    gl.uniform1f(at.rest, Math.min((w * 0.78) / width, (h * (w < 700 ? 0.64 : 0.6)) / height));
    gl.uniform1f(at.dpr, dpr);
    gl.uniform1f(at.touch, pull.touch);
    gl.drawArrays(gl.POINTS, 0, grid[0] * grid[1]);
  }

  function step(now) {
    frame = requestAnimationFrame(step);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    // The count waits for the relief to stand, and never runs faster than the eye can follow.
    const wait = calm || (gl && now - born > (seen ? 250 : 700)) || (!gl && now - begin > 2500);
    if (wait) shown = Math.min(goal, shown + Math.min(dt / (seen ? 0.7 : 1.7), (goal - shown) * dt * 7 + dt * 0.12));
    track.style.setProperty('--p', shown);
    const text = String(Math.round(shown * 100));
    if (number.textContent !== text) number.textContent = text;
    const soft = 1 - Math.exp(-dt * 3.5);
    const t = (now - begin) / 1000;
    turn.x += ((pull.on ? pull.x * 1.1 : Math.sin(t * 0.7 + 0.9) * 0.42) - turn.x) * soft;
    turn.y += ((pull.on ? pull.y * 0.7 : Math.cos(t * 0.5) * 0.14) - turn.y) * soft;
    pull.touch += (pull.on - pull.touch) * soft;
    if (shown >= 1 && full) { full(); full = null; }
    const landing = land < 0 ? 0 : Math.min(1, (now - land) / 900);
    if (gl && !calm) draw(now, ease(landing));
    if (landing === 1 && landed) { landed(); landed = null; }
  }

  const map = new Image();
  map.crossOrigin = 'anonymous';
  map.onload = () => { image = map; if (!calm) start(); };
  map.src = depth;
  requestAnimationFrame(step);

  return {
    /** Say how much is here, 0 to 1. */
    set(part) { goal = Math.max(goal, part); },
    /** Count to 100 and lay the relief down where the picture is. After this the picture can take over. */
    async finish() {
      goal = 1;
      await new Promise((done) => { full = done; });
      box.classList.add('landing');
      if (gl && !calm) await new Promise((done) => { landed = done; land = performance.now(); });
    },
    /** Fade away over whatever is behind. */
    leave(duration = 450) {
      root.classList.remove('loading');
      const gone = () => {
        cancelAnimationFrame(frame);
        for (const [name, fn] of [['pointermove', move], ['pointerdown', move], ['pointerup', leave], ['pointercancel', leave]]) removeEventListener(name, fn);
        gl?.getExtension('WEBGL_lose_context')?.loseContext();
        box.remove();
      };
      box.style.pointerEvents = 'none';
      return box.animate([{ opacity: 1 }, { opacity: 0 }], { duration, easing: 'ease-out', fill: 'forwards' }).finished.then(gone, gone);
    },
    /** Something is missing: say so and stay. */
    fail(text) { box.querySelector('p').textContent = text; },
  };
}
