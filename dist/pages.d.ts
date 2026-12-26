import { DepthTransition, type Mark, type Options } from './index.js';
/**
 * Continuous page changes for sites made of ordinary HTML pages. Links are caught, the next page is fetched, and
 * its content is swapped in at the cut, so the browser never reloads and the picture never goes away.
 *
 * Every page marks the part that changes, and says which picture it has:
 *
 *   <main data-depth-page data-depth-image="road.jpg" data-depth-map="road.depth.jpg" data-depth-focus="0.4 0.5">
 *   <main data-depth-page data-depth-video="clip.depth.mp4">
 *
 * For a different picture on small screens, put a `<picture data-depth-scene hidden>` inside that part instead. Every
 * `<source>` and the `<img>` carry their own `data-depth-map`. See `readPicture`.
 *
 * A page with a video can name a picture and its map as well. They show while the video loads, and stay when the
 * browser cannot play it or the visitor asked for less motion.
 */
export interface PageInfo {
    url: URL;
    /** The page content that is on screen, or about to leave. */
    container: HTMLElement;
}
export interface PagesOptions extends Omit<Options, 'content'> {
    /** The canvas to draw on, or a selector. Left out, a full-screen one is added behind the page. */
    canvas?: HTMLCanvasElement | string;
    /** Which part of each page changes. Default `[data-depth-page]`. */
    container?: string;
    /** Play the effect between pages. False still changes pages without a reload. A function decides each time. Default true. */
    play?: boolean | ((from: URL, to: URL) => boolean);
    /** Fetch a page when the pointer or the focus reaches its link. Default true. */
    prefetch?: boolean;
    /** Seconds the effect takes while the picture of a `data-depth-expand` link grows. Default: as long as every other transition. */
    expandSeconds?: number;
    /** How many pictures stay loaded. Default 6. */
    keep?: number;
    mark?: Mark;
    /** A link was followed. Clean up what the old page started. */
    onLeave?: (from: PageInfo, to: URL) => void;
    /** The new content is in the document, still covered. Start its scripts here. Also runs for the first page. */
    onEnter?: (page: PageInfo, from: URL | null) => void;
    /** The transition is over. */
    onDone?: (page: PageInfo) => void;
}
export declare class DepthPages {
    readonly stage: DepthTransition;
    /** Turn the effect between pages on or off at any time. */
    play: boolean | ((from: URL, to: URL) => boolean);
    /** Resolves when the first picture is on screen. */
    readonly ready: Promise<void>;
    private readonly options;
    private readonly selector;
    private readonly html;
    private readonly recent;
    private readonly ownCanvas;
    private readonly speaker;
    private readonly restoration;
    private container;
    private url;
    private trip;
    private next;
    private timer;
    private watcher;
    /** The picture this page should have on this screen. */
    private wanted;
    constructor(options?: PagesOptions);
    private begin;
    /** Load what a page shows: its video, or the still picture when a video is not possible or not wanted. */
    private load;
    /** True while a page change is under way. */
    get running(): boolean;
    /** Go to another page of the site from code. Pass an image of the next page and it grows to the full screen, as with `data-depth-expand`. */
    go(to: string | URL, { play, picture }?: {
        play?: boolean;
        picture?: HTMLImageElement;
    }): Promise<void>;
    /** Fetch a page and its picture early. */
    prefetch(to: string | URL): Promise<void>;
    /** Stop catching links and free everything. The page stays as it is. */
    destroy(): void;
    /** The screen was resized or turned: a `<picture>` may now ask for another file. */
    private readonly fit;
    /** Get the page behind a growing picture as it comes into view, so the effect can start with the click. */
    private watch;
    /** The address behind a link we should handle, or null to leave it to the browser. */
    private address;
    private readonly click;
    private readonly near;
    private readonly pop;
    /** Keep the scroll position with the history entry. By the time "back" is pressed it is too late to ask. */
    private readonly remember;
    private readonly scrolled;
    private travel;
    private growable;
    /**
     * Play the effect inside the picture of a link while it grows to the full screen. The canvas itself takes the place
     * of the picture. The old page stays around it until it is covered, and the new page is swapped in at the end.
     */
    private open;
    /** For a page that is still loading: grow a copy of the picture, then hand over to the same picture on the canvas. */
    private expand;
    /** Play the effect towards a page that may still be loading. */
    private cover;
    private commit;
    private scroll;
    /** Mark the links to this page, in menus that stay in place. */
    private current;
    private page;
    private sceneOf;
    /** Keep the pictures used last, forget the rest. */
    private used;
}
/** Start continuous page changes. Call it once per visit, from a script outside the part that changes. */
export declare function startPages(options?: PagesOptions): DepthPages;
