# prompt.md: guide for AI assistants

You are helping someone add `depth-map-transition` to their application. This file is the reference. Follow it instead of guessing the API: everything exported is listed here.

## What it is

A page transition drawn on one `<canvas>` with WebGL 2. Each page (or section) has a **scene**: a picture plus a depth map (white is near, black is far). Going from scene A to scene B:

1. Progress 0 to 0.36: A's nearest areas turn iridescent first, then its background. Blur and zoom rise.
2. **The cut**, at progress 17/47: the screen is fully covered and blurred. The picture switches from A to B. `onCut` runs here. **This is where the page content or route must change.**
3. Progress 0.36 to 1: B clears from its background forward. Blur and zoom fall. A ring of marks spreads.

One canvas must live **above** whatever changes between pages. If it unmounts on navigation, there is no transition.

## Ask or find out first

- Framework and router: Next.js App Router, React with another router, separate HTML pages (static site, WordPress, Laravel, Astro without its router), or a single page without a framework.
- Which routes or sections get a scene, and which picture each one uses.
- Whether the pictures are known at build time (make depth maps with the command) or uploaded by visitors (make them in the browser).

## Steps

1. Install: `npm install github:hussamshannan/depth-map-transition`
2. Make depth maps, once, at build time:
   ```bash
   npm install --save-dev onnxruntime-node sharp
   npx depth-map public/scenes/*.jpg      # writes name.depth.jpg next to each picture
   npx depth-map public/scenes/clip.mp4   # writes clip.depth.mp4, needs ffmpeg
   ```
   Commit the results. Never invent a depth map or reuse the picture as its own depth map.
3. Mount one stage (see the recipe for the framework).
4. Route every in-app link through `go(id, { onCut })` and change the page inside `onCut`.
5. Check the list at the end of this file.

## Exports

```ts
// depth-map-transition
class DepthTransition {
  constructor(canvas: HTMLCanvasElement, options?: Options);
  load(id: string, scene: Scene): Promise<void>;      // safe to call twice
  replace(id: string, scene: Scene): Promise<void>;
  unload(id: string): void;
  has(id: string): boolean;
  show(id: string): void;                             // no effect
  go(id: string | (() => string), o?: {
    onCut?: () => void;
    onFrame?: (progress: number, state: FrameState) => void;
    wait?: Promise<unknown>;                          // stay covered at the cut until this is done
    speed?: number;                                   // this run only: 0.2 is slow motion
    replay?: boolean;                                 // play even if the scene is already on screen
  }): Promise<boolean>;
  seek(from: string, to: string, progress: number): void;  // 0 to 1, for scroll or a slider
  set(settings: Partial<Settings>): void;
  get(): Settings;
  setMark(mark: 'bar' | 'dot' | 'plus' | CanvasImageSource): void;
  setContent(content: HTMLElement | null): void;
  destroy(): void;
  readonly current: string | null;
  readonly running: boolean;
  readonly supported: boolean;                        // false without WebGL 2
}
type Picture = string | HTMLImageElement | HTMLCanvasElement | ImageBitmap;
type Scene =
  | { image: Picture; depth: Picture; focus?: readonly [number, number] }  // focus: 0 to 1 from the top left
  | { video: string; focus?: readonly [number, number] };                  // the .depth.mp4 file
interface Options extends Partial<Settings> {
  content?: HTMLElement | null;      // blurs and zooms with the picture
  fadeContent?: boolean;             // false; also fade it, so solid blocks do not hide the picture
  maxPixelRatio?: number;            // 2 while something moves, 3 for a photo at rest
  respectReducedMotion?: boolean;    // true
}
const DEFAULTS: Settings; const PALETTES: Record<'original' | 'ember' | 'glacier' | 'orchard' | 'silver', readonly string[]>;
function stateAt(progress: number, settings?: Settings): FrameState;       // pure, no DOM

// depth-map-transition/pages   (separate HTML pages, like Barba.js)
startPages(options?: Omit<Options, 'content'> & {
  canvas?: HTMLCanvasElement | string;                // left out: a full-screen canvas is added
  container?: string;                                 // '[data-depth-page]'
  play?: boolean | ((from: URL, to: URL) => boolean); // true
  prefetch?: boolean; keep?: number; mark?: Mark;     // true, 6 pictures, 'bar'
  onLeave?: (from: { url: URL; container: HTMLElement }, to: URL) => void;
  onEnter?: (page: { url: URL; container: HTMLElement }, from: URL | null) => void;
  onDone?: (page: { url: URL; container: HTMLElement }) => void;
}): DepthPages;                                       // .play, .go(url, { play }), .prefetch(url), .running, .ready, .stage, .destroy()

// depth-map-transition/react
<DepthStage scenes={Record<string, Scene>} initial={string} settings? options? mark? canvasStyle? canvasClassName? contentClassName? onError?>
useDepthStage(): { go, preload(id), scene, ready, engine }                 // only below <DepthStage>

// depth-map-transition/depth   (needs onnxruntime-web)
estimateDepth(source: HTMLImageElement | HTMLCanvasElement | ImageBitmap, o?: { model?, wasmPaths?, onProgress? }): Promise<HTMLCanvasElement>;
```

## Settings and defaults

`seconds 1.57`, `blur 50`, `zoom 0.27`, `depthCurve 0.65`, `softness 0.2`, `reverse false`, `bands 3`, `color 1`, `palette PALETTES.original` (exactly six `#rrggbb`), `ring 0.44` (0 is off), `ringWidth 212`, `markSpacing 40`, `parallax 0` (0 to 1: the picture turns with the mouse by its depth, 0 is off).

The defaults reproduce the original design. Only change them when the person asks. Useful answers:

- "Slower" or "faster": `seconds`.
- "Too colourful": lower `color`, or use `PALETTES.silver`.
- "Remove the dots" or "the pattern": `ring: 0`.
- "Use our brand": six brand colours in `palette`, light to dark to light so the loop has no hard step, and `setMark(logoImage)`.
- "Calmer": `blur: 25, zoom: 0.1, ring: 0`.

## Recipe: separate HTML pages

Use `depth-map-transition/pages`. Do not write your own fetch and swap code.

1. In the shared layout or in every page, give the element that changes `data-depth-page`, `data-depth-image`, `data-depth-map` and, if needed, `data-depth-focus="x y"`. For a clip, use `data-depth-video`, and keep `data-depth-image` and `data-depth-map` as its still picture for loading, reduced motion and browsers that cannot play it. Paths are relative to that page.
   For another crop on phones, put `<picture data-depth-scene hidden>` inside that element instead: every `<source media="..." srcset="...">` and the `<img>` carry their own `data-depth-map` (made from that same crop), and `data-depth-video` or `data-depth-focus` if needed. `readPicture(element)` from the main export does the same without `startPages`.
2. Keep the header, footer and scripts **outside** that element.
3. Load one module script on every page: `import { startPages } from 'depth-map-transition/pages'; startPages();`
4. Move code that sets up page content (sliders, forms, analytics page views) into `onEnter`, and its clean-up into `onLeave`. Scripts inside the swapped element do not run.
5. Put the background colour on `html`, so it does not cover the canvas.

Links stay plain `<a href>`. Leave out a link with `data-depth-ignore`, for example logout or a page with a different layout. For a link that shows the next page's picture, add `data-depth-expand` to the `<a>`: its `<img>` grows to full screen while the effect plays inside it. To offer an on and off switch, set `pages.play`. A page without the container, a non-HTML answer or a network error becomes a normal page load.

`demo/site/` is a working example. Do **not** use this in Next.js or another client-side router: they own the links there.

## Recipe: Next.js App Router

Copy `examples/next/components/stage.tsx` from this repository and change its `scenes`, keyed by pathname. It exports `Stage`, for `app/layout.tsx`, and `DepthLink`, a drop-in for `next/link`. It already handles new-tab clicks, the back button, preloading on hover, and opening any route directly. The core of it:

```tsx
'use client';
const { go } = useDepthStage();
void go(href, { onCut: () => router.push(href) });
```

`app/layout.tsx` can stay a server component. `Stage` must be in the **root** layout, not in a page or a template.

## Recipe: React with another router

Wrap the routes in `<DepthStage>` and navigate in `onCut`: `go(path, { onCut: () => navigate(path) })`. For back and forward, watch the location in an effect and call `go(pathname)` when it differs from `scene`.

## Recipe: one page, no framework

```ts
const stage = new DepthTransition(canvas, { content: document.querySelector('main') });
await stage.load('home', { image: '/a.jpg', depth: '/a.depth.jpg' });
stage.show('home');

async function open(id: string) {
  await stage.load(id, scenes[id]);
  await stage.go(id, { onCut: () => render(id) });
}
```

## Recipe: tie it to scroll

```ts
addEventListener('scroll', () => {
  const box = section.getBoundingClientRect();
  stage.seek('a', 'b', Math.min(1, Math.max(0, -box.top / (box.height - innerHeight))));
}, { passive: true });
```

`seek` does not call `onCut`. The cut is at `CUT`, exported from the main entry (17/47).

## Recipe: visitor uploads

```ts
const image = await createImageBitmap(file);
const depth = await estimateDepth(image, { onProgress });
await stage.load('upload', { image, depth });
```

The first call downloads about 38 MB. Show progress, and do not start it before the visitor picks a file.

## Rules

- Create the engine in the browser only: in an effect or event, never while rendering on a server. `DepthStage` does this for you.
- `await load(id)` before `go`, `show` or `seek`, or they throw. In React, `go` loads by itself.
- Do not change the page before calling `go`, or after its promise resolves. Change it in `onCut`.
- `go` resolves `false` when a newer call replaced it. That is normal. `onCut` still ran once, unless its `wait` had not finished.
- Call `destroy()` when a stage you created yourself goes away.
- Keep the React `scenes` object outside the component.
- Do not turn off `respectReducedMotion`.
- Do not set `filter`, `transform` or `transform-origin` on the content element itself. The engine owns them during a transition.
- Do not rewrite the shaders to change the look. Use the settings.

## When something is wrong

| What you see | Cause and fix |
| --- | --- |
| No picture, only a background colour | Something opaque covers the canvas at `z-index: -1`. Move the background from `body` to `html` |
| Canvas is empty and has no height | Give the canvas a size in CSS |
| `scene "x" is not loaded` | Await `load("x", …)` first |
| `could not load …` | Wrong path, or the image host sends no CORS headers |
| No animation at all, pages just switch | "Reduce motion" is on, or WebGL 2 is missing: check `stage.supported` |
| The transition cuts off or restarts from nothing | The stage unmounts on navigation. Move it above the routes |
| The text changes before or after the cover | Navigation is outside `onCut`, or the page is slow to load: prefetch it |
| Everything reloads on a click, with `startPages` | The next page has no `data-depth-page`, or answers with an error or a redirect to another site |
| A slider or form is dead after a page change | Its script ran only on the first page. Start it in `onEnter` |
| Colour arrives in the wrong order | The depth map is inverted: set `reverse: true` |
| A fixed header jumps | It is inside the content element. Move it outside |
| Video stays still on iPhone | Low power mode stops video. The first frame still shows |

## Check before you say it is done

- [ ] Clicking a link plays the effect, and the content changes while the screen is covered.
- [ ] Back and forward show the right picture.
- [ ] Opening every route directly shows its own scene.
- [ ] Clicking quickly several times ends on the last page clicked.
- [ ] With "reduce motion" on, pages switch at once.
- [ ] It looks right on a narrow phone: adjust `focus` if the subject is cropped.
- [ ] The production build passes.

## Where things are

`src/timeline.ts` timing and numbers, `src/shaders.ts` the look, `src/index.ts` the engine, `src/pages.ts` page changes for HTML sites, `src/react.ts` React, `src/depth.ts` depth in the browser, `bin/depth-map.mjs` the command, `demo/` a full page with every setting, `demo/site` separate pages, `examples/basic` the smallest page, `examples/next` a Next.js app. The README explains how the effect works.
