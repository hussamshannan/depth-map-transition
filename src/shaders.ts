export const VERTEX = `#version 300 es
in vec2 a; out vec2 uv;
void main() { uv = a * .5 + .5; gl_Position = vec4(a, 0, 1); }`;

/** Pass 1: picture, colour layer cut by depth, ring of marks. Works in a 1920x1080 space centred on the screen. */
export const COMPOSITE = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D picture, depth, mark, between;
uniform vec2 screen, focus, lean;
uniform vec3 palette[6];
uniform float unit, packedVideo, aspect, wipe, cycles, ring;
uniform float curve, softness, reversed, strength, ringAlpha, ringWidth, spacing, useMark, betweenAt, betweenSoft, betweenShow, direct;

vec3 colorAt(float t) { t = fract(t) * 6.; int i = int(t); return mix(palette[i], palette[(i + 1) % 6], fract(t)); }

float erf(float x) {
  float s = sign(x); x = abs(x); float t = 1. / (1. + .47047 * x);
  return s * (1. - t * (.3480242 + t * (-.0958798 + t * .7478556)) * exp(-x * x));
}

// 1 is near, 0 is far. A video carries its map in the bottom third.
float depthAt(vec2 q) {
  return packedVideo > .5 ? texture(picture, vec2(q.x, (2. + clamp(q.y, .002, .998)) / 3.)).r : texture(depth, q).r;
}

void main() {
  vec2 p = (uv - .5) * screen / unit;                    // 1080p pixels from the centre, y up

  // cover fit, keeping the focus point in view
  vec2 view = screen / unit;
  vec2 size = view.x / view.y > aspect ? vec2(view.x, view.x / aspect) : vec2(view.y * aspect, view.y);
  vec2 q = (vec2(uv.x, 1. - uv.y) * view + (size - view) * focus) / size;

  // The picture turns with the mouse. Walk from near to far until the ray meets the depth map, so near things
  // move most and cover what is behind them. A little zoom keeps the borders out of view.
  if (lean != vec2(0)) {
    q = .5 + (q - .5) * (1. - abs(lean) * 1.1);
    vec2 start = q; float before = 1., level = 1.;
    for (int i = 0; i <= 14; i++) {
      level = 1. - float(i) / 14.;
      if (depthAt(start - lean * (level - .45)) >= level) break;
      before = level;
    }
    for (int i = 0; i < 4; i++) {
      float middle = (before + level) * .5;
      if (depthAt(start - lean * (middle - .45)) >= middle) level = middle; else before = middle;
    }
    q = start - lean * (level - .45);
  }

  vec3 c; float d;                                       // d: 1 is near, 0 is far
  if (packedVideo > .5) {                                // picture in the top two thirds, depth in the bottom third
    c = texture(picture, vec2(q.x, clamp(q.y, .001, .999) * 2. / 3.)).rgb;
  } else {
    c = texture(picture, q, -.5).rgb;                    // a little sharper than the browser would choose
  }
  d = depthAt(q);
  float place = d;
  d = pow(d, curve);
  d = mix(d, 1. - d, reversed);

  // the gradient wipe: a soft threshold that travels through the depth map
  float layer = clamp((d - (wipe * (1. + softness) - softness)) / softness, 0., 1.);
  float brightness = dot(c, vec3(.299, .587, .114));
  c = mix(c, colorAt(brightness * cycles), layer * strength);

  if (ring > 0. && ringAlpha > 0.) {
    float r = length(p), radius = 538.87 * ring, half_ = ringWidth * .5 * ring, s = 103. * 1.41421;
    float band = .5 * (erf((r - radius + half_) / s) - erf((r - radius - half_) / s));
    vec2 cell = p / spacing; float m;
    if (useMark > .5) m = textureGrad(mark, vec2(fract(cell.x), 1. - fract(cell.y)), dFdx(cell), dFdy(cell)).a;
    else {
      vec2 g = (fract(cell) - .5) * 42.; g.x += g.y * .35;
      vec2 b = abs(g) - vec2(12., 6.5); m = 1. - smoothstep(-.8, .8, max(b.x, b.y));
    }
    c = mix(c, vec3(1), ringAlpha * m * band);
  }
  // A layer inside the picture: what is nearer stands in front of it. If the picture will be blurred, only the cover
  // goes along, in alpha, and the layer itself is added afterwards, so it stays sharp.
  float free = betweenAt < 0. ? 0. : betweenShow * (1. - smoothstep(betweenAt - betweenSoft, betweenAt + betweenSoft, place));
  if (direct > .5 && free > 0.) {
    vec4 l = texture(between, vec2(uv.x, 1. - uv.y) - lean * (betweenAt - .45)) * free;
    c = c * (1. - l.a) + l.rgb;
  }
  o = vec4(c, direct > .5 ? 1. : free);
}`;

/** Passes 2 and 3: gaussian blur, one axis each. The last one also zooms. */
export const BLUR = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D source, between; uniform vec2 step_, slide; uniform float scale, layered;
void main() {
  vec2 c = (uv - .5) / scale + .5; vec4 sum = vec4(0); float total = 0.;
  for (int i = -16; i <= 16; i++) {
    float x = float(i) * .1875, w = exp(-.5 * x * x);
    sum += texture(source, c + step_ * x) * w; total += w;
  }
  sum /= total;
  if (layered > .5) { vec4 l = texture(between, vec2(uv.x, 1. - uv.y) - slide) * sum.a; sum = vec4(sum.rgb * (1. - l.a) + l.rgb, 1); }
  o = sum;
}`;
