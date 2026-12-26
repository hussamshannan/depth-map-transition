/** The timing and the numbers of the effect. Nothing in this file touches the DOM. */

export interface Settings {
  /** Length of the whole transition, in seconds. */
  seconds: number;
  /** Blur at the cut, on After Effects' "Blurriness" scale at 1080p. Sigma in pixels is this times 0.3. */
  blur: number;
  /** Extra zoom at the cut. 0.27 is 127%. */
  zoom: number;
  /** Bends the depth map (depth ^ curve). Below 1, middle distance behaves as if it were nearer. */
  depthCurve: number;
  /** Softness of the moving depth edge, from 0.01 (hard) to 1. */
  softness: number;
  /** Swap near and far. */
  reverse: boolean;
  /** How many times the palette repeats over the brightness range when a scene is fully clear. */
  bands: number;
  /** Strength of the colour layer, 0 to 1. */
  color: number;
  /** Six colours that loop, as #rrggbb. */
  palette: readonly string[];
  /** Strength of the ring of marks, 0 to 1. 0 turns it off. */
  ring: number;
  /** Thickness of the ring at 1080p, before it scales up. */
  ringWidth: number;
  /** Distance between the marks at 1080p. */
  markSpacing: number;
  /** How far the picture turns with the mouse, 0 to 1: near things move more than far things. 0 turns it off. */
  parallax: number;
}

export const PALETTES = {
  original: ['#ebffad', '#fff074', '#f0a522', '#eea9f1', '#c9c9ff', '#a8baff'],
  ember: ['#fff3c4', '#ffc247', '#f2541b', '#a3123f', '#5b1030', '#ff9b6a'],
  glacier: ['#f2fdff', '#b5ecff', '#4fb4f0', '#2a5bd7', '#b9b4ff', '#d8fff1'],
  orchard: ['#f6ffd1', '#c5ec5a', '#4ea84a', '#ffd84d', '#ff8f5c', '#ffd9c7'],
  silver: ['#ffffff', '#d5d9dc', '#8d9499', '#4a5055', '#a9b0b5', '#eef1f3'],
} as const;

export const DEFAULTS: Readonly<Settings> = {
  seconds: 1.57,
  blur: 50,
  zoom: 0.27,
  depthCurve: 0.65,
  softness: 0.2,
  reverse: false,
  bands: 3,
  color: 1,
  palette: PALETTES.original,
  ring: 0.44,
  ringWidth: 212,
  markSpacing: 40,
  parallax: 0,
};

/** 17 frames before the cut and 30 after it, as in the original. */
export const CUT = 17 / 47;

/** Everything the renderer needs to draw one moment. */
export interface FrameState {
  /** false while the old scene is on screen, true after the cut. */
  incoming: boolean;
  /** 0: the colour layer covers everything. 1: it is gone. */
  wipe: number;
  /** Palette repeats at this moment. */
  cycles: number;
  blur: number;
  /** Scale of the whole picture, 1 or more. */
  scale: number;
  /** Scale of the ring, 0 when there is none. */
  ring: number;
}

/** A clear scene with no effect on it. */
export const CLEAR: Readonly<FrameState> = { incoming: true, wipe: 1, cycles: 3, blur: 0, scale: 1, ring: 0 };

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** CSS-style cubic bezier easing. */
export function bezier(x1: number, y1: number, x2: number, y2: number): (p: number) => number {
  const at = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  return (p) => {
    if (p <= 0) return 0;
    if (p >= 1) return 1;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      if (at(x1, x2, mid) < p) lo = mid;
      else hi = mid;
    }
    return at(y1, y2, (lo + hi) / 2);
  };
}

const outWipe = bezier(0.167, 0, 0.833, 1);
const outBlur = bezier(1, 0, 0.685, 1);
const outZoom = bezier(0.987, 0, 0.761, 1);
const inAll = bezier(0.134, 0, 0, 1);
const inRing = bezier(0.096, 0, 0, 1);

/** The state of the effect at `progress`, from 0 (old scene) to 1 (new scene). */
export function stateAt(progress: number, s: Settings = DEFAULTS): FrameState {
  const t = clamp01(progress);
  if (t < CUT) {
    const p = t / CUT;
    const w = outWipe(p);
    return { incoming: false, wipe: 1 - w, cycles: lerp(s.bands, 0.4, w), blur: s.blur * outBlur(p), scale: 1 + s.zoom * outZoom(p), ring: 0 };
  }
  const p = (t - CUT) / (1 - CUT);
  const w = inAll(p);
  // The new scene starts a little less blurred and zoomed than the old one ended: 45 after 50, 120% after 127%.
  return { incoming: true, wipe: w, cycles: lerp(0.4, s.bands, w), blur: s.blur * 0.9 * (1 - w), scale: 1 + s.zoom * (20 / 27) * (1 - w), ring: 2.68 * inRing(p) };
}
