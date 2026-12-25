import { DepthTransition, type Mark, type Options } from './index.js';
/**
 * Continuous page changes for sites made of ordinary HTML pages. Links are caught, the next page is fetched, and
 * its content is swapped in at the cut, so the browser never reloads and the picture never goes away.
 *
 * Every page marks the part that changes, and says which picture it has:
 *
 *   <main data-depth-page data-depth-image="road.jpg" data-depth-map="road.depth.jpg" data-depth-focus="0.4 0.5">
 *   <main data-depth-page data-depth-video="clip.depth.mp4">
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
    /** Seconds a picture takes to fill the screen when its link has `data-depth-expand`. Default 0.9. */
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
    constructor(options?: PagesOptions);
    private begin;
    /** True while a page change is under way. */
    get running(): boolean;
    /** Go to another page of the site from code. */
    go(to: string | URL, { play }?: {
        play?: boolean;
    }): Promise<void>;
    /** Fetch a page and its picture early. */
    prefetch(to: string | URL): Promise<void>;
    /** Stop catching links and free everything. The page stays as it is. */
    destroy(): void;
    /** The address behind a link we should handle, or null to leave it to the browser. */
    private address;
    private readonly click;
    private readonly near;
    private readonly pop;
    /** Keep the scroll position with the history entry. By the time "back" is pressed it is too late to ask. */
    private readonly remember;
    private readonly scrolled;
    private travel;
    /**
     * Grow the picture in a link until it fills the screen, then hand over to the same picture on the canvas, so the
     * effect starts from it. The picture in the link should be the one the next page has.
     */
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
