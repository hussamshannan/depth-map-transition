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
export declare const PALETTES: {
    readonly original: readonly ["#ebffad", "#fff074", "#f0a522", "#eea9f1", "#c9c9ff", "#a8baff"];
    readonly ember: readonly ["#fff3c4", "#ffc247", "#f2541b", "#a3123f", "#5b1030", "#ff9b6a"];
    readonly glacier: readonly ["#f2fdff", "#b5ecff", "#4fb4f0", "#2a5bd7", "#b9b4ff", "#d8fff1"];
    readonly orchard: readonly ["#f6ffd1", "#c5ec5a", "#4ea84a", "#ffd84d", "#ff8f5c", "#ffd9c7"];
    readonly silver: readonly ["#ffffff", "#d5d9dc", "#8d9499", "#4a5055", "#a9b0b5", "#eef1f3"];
};
export declare const DEFAULTS: Readonly<Settings>;
/** 17 frames before the cut and 30 after it, as in the original. */
export declare const CUT: number;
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
export declare const CLEAR: Readonly<FrameState>;
/** CSS-style cubic bezier easing. */
export declare function bezier(x1: number, y1: number, x2: number, y2: number): (p: number) => number;
/** The state of the effect at `progress`, from 0 (old scene) to 1 (new scene). */
export declare function stateAt(progress: number, s?: Settings): FrameState;
