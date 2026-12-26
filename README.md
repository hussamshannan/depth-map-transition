# depth-map-transition

Page transitions that move through depth.

![Three photos change into one another: the nearest parts turn yellow and violet first, the picture blurs, and the next photo clears from the background forward](demo/preview.webp)

The nearest things in a picture turn iridescent first, then the background, while everything blurs and zooms in. At the cut the next picture takes over, and clears from the background forward while a ring of small marks spreads out. It works with photos and video, in plain JavaScript, React and Next.js.

- No runtime dependencies: just WebGL 2 and about 8 kB of JavaScript, gzipped
- Fills its container like `object-fit: cover`, with a focus point you choose
- Can blur and zoom your page content together with the picture
- A command that makes the depth maps for you
- Follows "reduce motion", survives a lost graphics context, and still switches pages without WebGL

Using an AI assistant? Point it at [`prompt.md`](prompt.md).

## Demo

**[Try it live](https://hussamshannan.github.io/depth-map-transition/)**, or run it yourself:

```bash
git clone https://github.com/hussamshannan/depth-map-transition
cd depth-map-transition
npm install
npm run demo      # http://localhost:4321
```

Scroll or drag the ruler to move through the effect frame by frame, click the picture to open it full screen, change every setting with **Tweak**, try your logo in the ring, and add your own images. The [multi-page site](https://hussamshannan.github.io/depth-map-transition/demo/site/) shows the effect between real pages. An image gets its depth map in the browser, after a one-time download of the model. The code is in [`demo/`](demo), with the multi-page site in [`demo/site/`](demo/site). [`examples/basic`](examples/basic) is the smallest version, one HTML file.

## Install

```bash
npm install github:hussamshannan/depth-map-transition
```

## Quick start

### 1. Make the depth maps

Each picture needs a depth map: a grey copy where white is near and black is far.

```bash
npm install --save-dev onnxruntime-node sharp
npx depth-map public/scenes/*.jpg
```

`coast.jpg` gets a `coast.depth.jpg` next to it. The first run downloads the depth model, about 27 MB, and keeps it for next time. Your pictures are read, never changed.

### 2. Play the transition

```html
<canvas id="stage"></canvas>
<main id="page">…</main>
```

```css
#stage { position: fixed; inset: 0; width: 100%; height: 100%; z-index: -1; }
```

```ts
import { DepthTransition } from 'depth-map-transition';

const stage = new DepthTransition(document.querySelector('canvas')!, {
  content: document.querySelector<HTMLElement>('#page'), // optional: blurs and zooms with the picture
});

await stage.load('home', { image: '/scenes/coast.jpg', depth: '/scenes/coast.depth.jpg', focus: [0.72, 0.5] });
await stage.load('about', { image: '/scenes/road.jpg', depth: '/scenes/road.depth.jpg' });

stage.show('home');

await stage.go('about', {
  onCut: () => renderAboutPage(), // the picture is fully covered now, so swap the page here
});
```

## Between pages, without a reload

For sites made of ordinary HTML pages. Links are caught, the next page is fetched, and its content is swapped in at the cut, the way Barba.js does it. The browser never reloads, and the picture never goes away.

On every page, mark the part that changes and say which picture it has:

```html
<header>…stays in place…</header>

<main data-depth-page
      data-depth-image="/scenes/road.jpg"
      data-depth-map="/scenes/road.depth.jpg"
      data-depth-focus="0.42 0.5">
  …changes…
</main>
```

Then start it once, from a module script that every page loads:

```ts
import { startPages } from 'depth-map-transition/pages';

const pages = startPages({
  play: true,                                  // false changes pages at once, still without a reload
  onLeave: ({ container }, to) => {},          // stop what the old page started
  onEnter: ({ container, url }) => {},         // start the new page's scripts; also runs for the first page
});

pages.play = false;                            // change it at any time
pages.go('/about');                            // follow a link from code
```

What it takes care of:

- **Back and forward** play the effect and return to where the visitor had scrolled.
- **Slow pages.** The effect starts on the click. If the next page is not there yet, the screen stays covered, with the colours moving, until it is.
- **Fast clicking.** A transition is never cut short. The last page asked for comes next.
- **Prefetching** when the pointer or the keyboard focus reaches a link.
- **Everything else stays normal:** new tabs, downloads, other sites, links inside a page, missing pages, and visitors without JavaScript.
- **Accessibility:** focus moves to the new content, the new title is announced, and "reduce motion" is respected.

**Another picture on phones.** Put a `<picture>` inside the part that changes, in place of the `data-depth-*` addresses on it. It works like any `<picture>`: the first `<source>` whose `media` matches wins, or else the `<img>`. Each one brings its own depth map, and only the files for this screen are fetched. Turn the phone or resize the window, and the picture follows.

```html
<main data-depth-page>
  <picture data-depth-scene hidden>
    <source media="(max-width: 700px)" srcset="coast-mobile.jpg" data-depth-map="coast-mobile.depth.jpg">
    <img src="coast.jpg" data-depth-map="coast.depth.jpg" data-depth-focus="0.72 0.5" crossorigin alt="">
  </picture>
  ...
</main>
```

A clip goes in `data-depth-video` on the same elements. Give each `<source>` one file in `srcset`. A `<source>` with a `type`, or without a depth map or video, is passed over. `crossorigin` lets the browser use one download for both the tag and the effect. Without `startPages`, `readPicture(element)` returns `{ scene, still }` for `stage.load`.

On a link, `data-depth-play="false"` skips the effect and `data-depth-ignore` leaves the link to the browser. With `data-depth-expand`, the picture inside the link grows to fill the screen while the effect plays inside it, and becomes the next page: `<a href="road.html" data-depth-expand><img src="road.jpg" alt=""></a>`. Use the picture that the next page has. `expandSeconds` sets how long that takes, and the page behind the link is fetched when the picture comes into view. A clip goes in `data-depth-video`. Give that page `data-depth-image` and `data-depth-map` too: the still picture shows while the video loads, and stays when the browser cannot play it or the visitor prefers reduced motion. Two pages may share a picture. Scripts inside the part that changes do not run when it is swapped in, so start them in `onEnter`.

## React

Put `DepthStage` once, above everything that changes between pages.

```tsx
import { DepthStage, useDepthStage } from 'depth-map-transition/react';

const scenes = {
  home: { image: '/scenes/coast.jpg', depth: '/scenes/coast.depth.jpg' },
  about: { image: '/scenes/road.jpg', depth: '/scenes/road.depth.jpg' },
};

export function App() {
  return (
    <DepthStage scenes={scenes} initial="home">
      <Pages />
    </DepthStage>
  );
}

function Pages() {
  const [page, setPage] = useState('home');
  const { go } = useDepthStage();
  return <button onClick={() => go('about', { onCut: () => setPage('about') })}>About</button>;
}
```

`go` waits for the scene to load, so you can call it straight away. Call `preload(id)` on hover to have it ready sooner.

## Next.js

[`examples/next`](examples/next) is a complete App Router project. The important file is [`components/stage.tsx`](examples/next/components/stage.tsx), which you can copy: it has one scene per route, a `DepthLink` that changes the route at the cut, and support for the back button. Use it in the root layout, so the stage stays mounted between pages:

```tsx
// app/layout.tsx
<body>
  <Stage>
    <nav><DepthLink href="/">Home</DepthLink><DepthLink href="/about">About</DepthLink></nav>
    <main>{children}</main>
  </Stage>
</body>
```

`next dev` compiles a page the first time you visit it, so the text can change late there. A production build does not have that delay.

## Video

```bash
npx depth-map clip.mp4 --seconds 5 --start 2
```

```ts
await stage.load('desert', { video: '/scenes/clip.depth.mp4' });
```

This needs [ffmpeg](https://ffmpeg.org). The result, `clip.depth.mp4`, is one looping file: a 1920x1080 picture on top and its depth map below, so the two can never drift apart. It takes a while, roughly a second per frame on a small machine, so do it once and ship the file.

## Images you only get at run time

For a visitor's upload, make the depth map in the browser. The picture is not sent anywhere.

```bash
npm install onnxruntime-web
```

```ts
import { estimateDepth } from 'depth-map-transition/depth';

const image = await createImageBitmap(file);
const depth = await estimateDepth(image, { onProgress: (received, total) => {} });
await stage.load('upload', { image, depth });
```

The first call downloads the model (27 MB) and the runtime (11 MB). By default they come from Hugging Face and jsDelivr. For production, host them yourself and pass `model` and `wasmPaths`.

## Settings

Pass these to the constructor, to `stage.set({ … })` at any time, or to `settings` in React.

| Setting | Default | What it does |
| --- | --- | --- |
| `seconds` | `1.57` | Length of the whole transition, the same as the original After Effects version |
| `blur` | `50` | Blur at the cut |
| `zoom` | `0.27` | Extra zoom at the cut: 0.27 is 127% |
| `depthCurve` | `0.65` | Below 1, middle distance behaves as if it were nearer |
| `softness` | `0.2` | Softness of the moving edge, 0.01 to 1 |
| `reverse` | `false` | Swap near and far |
| `bands` | `3` | How often the palette repeats across the brightness range |
| `color` | `1` | Strength of the colour, 0 to 1 |
| `palette` | `PALETTES.original` | Six `#rrggbb` colours. Also: `ember`, `glacier`, `orchard`, `silver` |
| `ring` | `0.44` | Strength of the ring of marks. 0 turns it off |
| `ringWidth` | `212` | Thickness of the ring |
| `markSpacing` | `40` | Distance between the marks |
| `parallax` | `0` | How far the picture turns with the mouse, 0 to 1. Near things move more than far things. Off by default; 0.5 is a good start. `stage.lean(x, y)` turns it from code |

Constructor only: `content`, `fadeContent` (default false), `maxPixelRatio` (default 2 while something moves, 3 for a photo at rest) and `respectReducedMotion` (default true).

**Your own mark.** The ring repeats a small bar. To use a logo, give `setMark` (or `mark` in React) a loaded image with a transparent background. Its shape is drawn in white.

```ts
const logo = new Image();
logo.src = '/logo.png';
await logo.decode();
stage.setMark(logo); // or 'bar', 'dot', 'plus'
```

## API

| | |
| --- | --- |
| `load(id, scene)` | Load a scene. Calling it twice is fine |
| `show(id)` | Put a scene on screen without the effect |
| `go(id, { onCut, onFrame, wait, replay, speed })` | Play the transition. Resolves `true` when it finished, `false` when a newer call took over. `wait` is a promise that holds the cover until something has loaded, `speed: 0.2` is slow motion |
| `seek(from, to, progress)` | Draw one moment, 0 to 1. For scroll or a slider |
| `set(settings)`, `get()` | Change or read the settings |
| `setMark(mark)`, `setContent(element)` | Change the mark or the content that moves along |
| `replace(id, scene)`, `unload(id)`, `has(id)` | Manage loaded scenes |
| `current`, `running`, `supported` | What is on screen, whether it is moving, whether WebGL 2 works |
| `destroy()` | Free everything |

In `go`, `onCut` runs exactly once, even if the transition is interrupted, so it is a safe place to change the route. The only exception is a `wait` that failed or had not finished.

## How it works

The effect is a rebuild of an After Effects composition. Every number below was read from that project, then checked against the finished video.

**The timeline.** The original is 47 frames at 30 frames per second. The cut comes after frame 17, a little over a third of the way in. The default length is the same, 1.57 seconds. `src/timeline.ts` turns a progress from 0 to 1 into the state of the effect, with no browser code in it.

| | Before the cut (17 frames) | After the cut (30 frames) |
| --- | --- | --- |
| Colour layer | grows from near to far | clears from far to near |
| Palette repeats | 3 down to 0.4 | 0.4 up to 3 |
| Blur | 0 to 50 | 45 to 0 |
| Zoom | 100% to 127% | 120% to 100% |
| Ring | none | grows from the centre past the corners |

**The colour layer.** It is the picture itself with its brightness mapped onto a looping palette: `palette(brightness × repeats)`. When the repeats drop to 0.4, the whole picture lands in the yellows, which is why the cut is hard to see.

**The depth wipe.** This is the heart of it, After Effects' Gradient Wipe with a depth map as the gradient. For every pixel, `d` is its depth, 1 near and 0 far:

```glsl
layer = clamp((d - (wipe * (1.0 + softness) - softness)) / softness, 0.0, 1.0);
```

`wipe` is a threshold that travels through the picture. At 0 the colour covers everything, at 1 it is gone, and in between only what is nearer than the threshold is covered.

**The ring.** A circle with a soft edge grows from the centre and reveals a grid of marks at 44% strength.

**Drawing.** `src/index.ts` draws three passes per frame: the picture with the colour and the ring, a horizontal blur, then a vertical blur that also applies the zoom. If a device is too slow, the next transition draws fewer pixels.

**Fit.** The picture covers the canvas, whatever shape either of them has. `focus` picks the point that stays in view when it is cropped. Your images are used as they are: nothing here compresses them, so optimise them as you normally would.

## Browsers

Needs WebGL 2: Chrome and Edge 56, Firefox 51, Safari 15 or later. Without it, pages still change and pictures still show, without the effect. Depth maps in the browser also need WebAssembly SIMD, which Safari has had since 16.4.

Photos, navigation and in-browser depth maps were tested in Chromium, Firefox and WebKit, the engine behind Safari. Video was tested in Chromium and Firefox. It follows Safari's rules for inline video, but has not been confirmed on a real Apple device.

## Good to know

- **Blank picture behind the page?** The React canvas sits at `z-index: -1`. Put your background colour on `html`, not on `body` or a full-page wrapper.
- **`position: fixed` inside the content** moves with the content during the transition, because `filter` and `transform` create a new containing block. Keep fixed headers outside the content element.
- **Images from another domain** need CORS headers, or WebGL refuses them.
- **Choosing pictures.** The effect shows best with a clear subject near the camera and real distance behind it.

## Work on it

```bash
npm install
npm test          # builds, then checks the timeline
npm run demo      # builds, then serves the demo on http://localhost:4321
```

`dist` is committed, so installing from GitHub needs no build step. Run `npm run build` before you commit a change in `src`.

## Credits

- The original After Effects transition is by the editor @editbymmh on Instagram.
- The words in the footer of the page demo stand inside the picture: `stage.setLayer({ picture: canvas, depth: 0.5 })` puts a canvas at a depth, and everything nearer covers it.
- The page demo scrolls with [GSAP](https://gsap.com) ScrollSmoother, loaded from a CDN. The package itself does not need it.
- Demo photos from Unsplash: Anubhav Saxena, Parrish Freeman, Chris Reyem, Austin Neill, Pierre Châtel-Innocenti, Pejvak Samadani, Luisa Peter and Cook Aynne. From Pexels: a photo by Iurii Ivashchenko, and videos by cottonbro studio. The peaks by @jonsoriginals and the boat by @harvon.x, both on Instagram, are used with their permission. They are not covered by those licences, so please do not reuse them.
- Depth maps: [Depth Anything V2 Small](https://huggingface.co/depth-anything/Depth-Anything-V2-Small), Apache 2.0.

The code is under the [MIT licence](LICENSE). The demo photos and videos stay under the [Unsplash](https://unsplash.com/license) and [Pexels](https://www.pexels.com/license/) licences. The demo's layout is inspired by [Ciel Rose](https://cielrose.tv).
