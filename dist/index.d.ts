import { type FrameState, type Settings } from './timeline.js';
export { CLEAR, CUT, DEFAULTS, PALETTES, bezier, stateAt } from './timeline.js';
export type { FrameState, Settings } from './timeline.js';
/** A picture: a URL, or anything WebGL can upload. */
export type Picture = string | HTMLImageElement | HTMLCanvasElement | ImageBitmap;
export interface PhotoScene {
    image: Picture;
    /** Grey picture of the same shot: white is near, black is far. Any resolution. */
    depth: Picture;
    /** The point to keep in view when the screen crops the picture, 0 to 1 from the top left. Default [0.5, 0.5]. */
    focus?: readonly [number, number];
}
export interface VideoScene {
    /** One file with the picture on top and its depth map below, at half the height. `npx depth-map clip.mp4` makes it. */
    video: string;
    focus?: readonly [number, number];
}
export type Scene = PhotoScene | VideoScene;
export type Mark = 'bar' | 'dot' | 'plus' | CanvasImageSource;
export interface Options extends Partial<Settings> {
    /** Page content that should blur and zoom together with the picture. */
    content?: HTMLElement | null;
    /** Also fade the content out before the cut and in after it, so solid blocks do not hide the picture. Default false. */
    fadeContent?: boolean;
    /** Upper limit for device pixel ratio. Default 2 while something moves and 3 for a photo at rest. */
    maxPixelRatio?: number;
    /** Follow the visitor's "reduce motion" setting and switch scenes without the effect. Default true. */
    respectReducedMotion?: boolean;
}
export interface GoOptions {
    /** Runs once at the cut, while the picture hides everything. Change the page content or the route here. */
    onCut?: () => void;
    /**
     * Start right away, then stay covered at the cut until this is done. Use it when the next page or scene is
     * still loading: the scene only has to be loaded by the time the promise resolves. If the promise fails,
     * the old scene comes back, `onCut` does not run, and `go` rejects with the same error.
     */
    wait?: Promise<unknown>;
    /** Play even when the scene is already on screen, for two pages that share a picture. */
    replay?: boolean;
    /** Start this far into the transition. Pass `stage.progress` to carry on from a `seek`. Default 0. */
    from?: number;
    /** Speed of this one run. 1 is normal, 0.2 is slow motion. */
    speed?: number;
    /** Runs on every drawn frame with the progress, 0 to 1. */
    onFrame?: (progress: number, state: FrameState) => void;
}
/** Something that stands inside the picture, for example words between the foreground and the background. */
export interface Layer {
    /** Drawn over the whole canvas, so give it the canvas' proportions. A transparent canvas works best. */
    picture: Exclude<Picture, string>;
    /** Where it stands: 0 is far, 1 is near. Everything nearer than this covers it. */
    depth: number;
    /** Softness of the edge where the picture covers it. Default 0.06. */
    softness?: number;
    /** 0 is invisible. Default 1. */
    opacity?: number;
}
/** A size to draw for that is not the size of the canvas. */
export interface Shape {
    width: number;
    height: number;
    focus?: readonly [number, number];
}
/**
 * Read a `<picture>` whose `<source>` elements each bring their own depth map, and choose the one for this screen the way
 * the browser does: the first `<source>` whose `media` matches, or else the `<img>`.
 *
 *   <picture>
 *     <source media="(max-width: 700px)" srcset="coast-mobile.jpg" data-depth-map="coast-mobile.depth.jpg">
 *     <img src="coast.jpg" data-depth-map="coast.depth.jpg" data-depth-focus="0.7 0.5" alt="">
 *   </picture>
 *
 * With `data-depth-video` the scene is that video, and the picture with its map comes back as `still`, for when a video
 * cannot play. A `<source>` without a map or a video of its own, or with a `type`, is passed over.
 */
export declare function readPicture(element: Element, base?: string | URL): {
    scene: Scene;
    still?: PhotoScene;
} | null;
export declare class DepthTransition {
    readonly canvas: HTMLCanvasElement;
    /** False when the browser has no WebGL 2. Scenes still switch, as plain pictures without the effect. */
    readonly supported: boolean;
    private settings;
    private readonly options;
    private readonly gl;
    private readonly scenes;
    private readonly loading;
    private composite;
    private blur;
    private targets;
    private markTexture;
    private markSource;
    private layer;
    private layerTexture;
    private at;
    private again;
    private lean_;
    private readonly observer;
    private width;
    private height;
    private quality;
    private shown;
    private state;
    private shape;
    private frame;
    private ticker;
    private stop;
    private dead;
    constructor(canvas: HTMLCanvasElement, options?: Options);
    /** The scene on screen now, or null before the first `show`. */
    get current(): string | null;
    get running(): boolean;
    /** Where the last `seek` left the effect. 0 when the picture is clear. */
    get progress(): number;
    /** Load a scene and name it. Safe to call twice: the second call waits for the first. */
    load(id: string, scene: Scene): Promise<void>;
    /** Load a scene again under the same name, for example when its picture changed. */
    replace(id: string, scene: Scene): Promise<void>;
    /** Forget a scene and free its memory. */
    unload(id: string): void;
    has(id: string): boolean;
    /** Put a loaded scene on screen with no transition. */
    show(id: string): void;
    /**
     * Transition to a loaded scene. Resolves true when it finished, false when another `go`, `show` or `seek`
     * took over. `onCut` runs exactly once, also when the transition is interrupted, so it is safe to change the
     * route in it. The one exception is a `wait` that failed or had not finished yet.
     * Pass a function instead of a name when the name is only known once `wait` is done.
     */
    go(target: string | (() => string), { onCut, onFrame, wait, replay, from: start, speed }?: GoOptions): Promise<boolean>;
    /** Draw one moment between two loaded scenes, from 0 to 1. Use it to tie the effect to scroll or a slider. */
    seek(from: string, to: string, progress: number): void;
    /** Change settings at any time, also in the middle of a transition. */
    set(settings: Partial<Settings>): void;
    get(): Settings;
    /**
     * Draw as if the canvas had this size in CSS pixels, while it keeps its real one. Stretch the canvas to that size
     * with a CSS transform and the picture is cropped and undistorted at every size, without new buffers. That is how
     * a picture grows from a frame to the full screen. Takes effect with the next frame. Null turns it off.
     */
    setShape(shape: Shape | null): void;
    /** The shape repeated in the ring. Pass an image or canvas with a transparent background for a logo. */
    setMark(mark: Mark): void;
    /** Put something inside the picture, at a depth of your choice: words that a mountain or a person stands in front of. Null takes it away. */
    setLayer(layer: Layer | null): void;
    /**
     * Turn the picture, from -1 to 1 each way. The mouse does this by itself while `parallax` is above 0. Call it to use
     * something else, such as the tilt of a phone. The picture follows softly.
     */
    lean(x: number, y: number): void;
    private readonly pointed;
    private readonly unpointed;
    /** Point the effect at the page content that should blur and zoom with the picture. */
    setContent(content: HTMLElement | null): void;
    /** Stop everything and free the memory. The object cannot be used after this. */
    destroy(): void;
    private fetch;
    private need;
    /** Run only the videos that are needed now, and redraw while one of them plays. */
    private play;
    private assign;
    private redraw;
    private present;
    private styleContent;
    private draw;
    private setup;
    private readonly lost;
    private readonly restored;
    private compile;
    private texture;
    private upload;
    private uploadLayer;
    private uploadMark;
    /**
     * Match the drawing size to the element. A photo at rest is drawn once, so it gets every pixel of the screen.
     * Moving pictures get fewer. Returns false while the canvas has no size.
     */
    private resize;
    private freeTargets;
    private pass;
}
