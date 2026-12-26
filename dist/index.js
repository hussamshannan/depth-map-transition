import { BLUR, COMPOSITE, VERTEX } from './shaders.js';
import { CLEAR, CUT, DEFAULTS, stateAt } from './timeline.js';
export { CLEAR, CUT, DEFAULTS, PALETTES, bezier, stateAt } from './timeline.js';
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
export function readPicture(element, base = element.baseURI) {
    for (const part of element.querySelectorAll('source, img')) {
        if (part.localName === 'source') {
            const media = part.getAttribute('media');
            if (part.hasAttribute('type') || (media && !matchMedia(media).matches))
                continue;
        }
        const read = (name) => { const v = part.getAttribute(name)?.trim().split(/[\s,]+/)[0]; return v ? new URL(v, base).href : null; };
        const image = read(part.localName === 'source' ? 'srcset' : 'src');
        const depth = read('data-depth-map');
        const video = read('data-depth-video');
        const point = part.getAttribute('data-depth-focus')?.trim().split(/[\s,]+/).map(Number);
        const focus = point?.length === 2 && point.every(Number.isFinite) ? [point[0], point[1]] : undefined;
        const still = image && depth ? { image, depth, focus } : undefined;
        if (video)
            return { scene: { video, focus }, still };
        if (still)
            return { scene: still };
    }
    return null;
}
const clamp01 = (n) => Math.min(1, Math.max(0, n));
const isVideo = (s) => 'video' in s;
const inline = (url) => /^(data|blob):/i.test(url);
async function picture(source) {
    if (typeof source !== 'string')
        return source;
    const image = new Image();
    if (!inline(source))
        image.crossOrigin = 'anonymous';
    // onload, not decode(): Safari's decode() can refuse pictures that it draws without trouble
    await new Promise((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error(`depth-map-transition: could not load ${source.slice(0, 120)}`));
        image.src = source;
    });
    return image;
}
/**
 * A big photo takes over 100 ms to decode when it is uploaded, long enough to freeze the effect. Decode it in the
 * background instead. Null when it is small or the browser cannot: then the upload takes the image itself.
 */
async function decoded(source, image) {
    if (typeof source !== 'string' || !(image instanceof HTMLImageElement) || image.naturalWidth * image.naturalHeight < 3e6)
        return null;
    try {
        return await createImageBitmap(await (await fetch(source, { cache: 'force-cache' })).blob());
    }
    catch {
        return null;
    }
}
/** Safari only decodes videos that are muted, inline, in the page and told to play, so do all four everywhere. */
async function clip(url) {
    const video = document.createElement('video');
    if (!inline(url))
        video.crossOrigin = 'anonymous';
    video.muted = video.defaultMuted = video.loop = video.playsInline = video.autoplay = true;
    video.preload = 'auto';
    for (const name of ['muted', 'playsinline', 'webkit-playsinline', 'data-depth-map-transition'])
        video.setAttribute(name, '');
    video.setAttribute('aria-hidden', 'true');
    video.tabIndex = -1;
    video.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none;z-index:-1';
    document.body.append(video);
    try {
        await new Promise((resolve, reject) => {
            video.onloadeddata = video.oncanplay = video.onplaying = () => resolve();
            video.onerror = () => reject(new Error(`depth-map-transition: could not load ${url.slice(0, 120)}`));
            video.src = url;
            video.load();
            video.play().catch(() => { }); // refused in low power mode: the first frame still shows
        });
        return video;
    }
    catch (error) {
        video.remove();
        throw error;
    }
}
export class DepthTransition {
    canvas;
    /** False when the browser has no WebGL 2. Scenes still switch, as plain pictures without the effect. */
    supported;
    settings;
    options;
    gl;
    scenes = new Map();
    loading = new Map();
    composite;
    blur;
    targets = [];
    markTexture = null;
    markSource = 'bar';
    layer = null;
    layerTexture = null;
    at = 0;
    again = 0;
    lean_ = { x: 0, y: 0, toX: 0, toY: 0, frame: 0, last: 0 };
    observer;
    width = 0;
    height = 0;
    quality = 1;
    shown = null;
    state = CLEAR;
    shape = null;
    frame = 0;
    ticker = 0;
    stop = null;
    dead = false;
    constructor(canvas, options = {}) {
        this.canvas = canvas;
        this.options = options;
        this.settings = { ...DEFAULTS };
        this.assign(options);
        this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false });
        this.supported = this.gl !== null;
        if (this.gl)
            this.setup();
        canvas.addEventListener('webglcontextlost', this.lost);
        canvas.addEventListener('webglcontextrestored', this.restored);
        this.observer = new ResizeObserver(() => this.redraw());
        this.observer.observe(canvas);
        addEventListener('pointermove', this.pointed, { passive: true });
        document.documentElement.addEventListener('pointerleave', this.unpointed);
    }
    /** The scene on screen now, or null before the first `show`. */
    get current() { return this.shown; }
    get running() { return this.stop !== null; }
    /** Where the last `seek` left the effect. 0 when the picture is clear. */
    get progress() { return this.at; }
    /** Load a scene and name it. Safe to call twice: the second call waits for the first. */
    load(id, scene) {
        const known = this.loading.get(id);
        if (known)
            return known;
        const job = this.fetch(id, scene);
        this.loading.set(id, job);
        job.catch(() => this.loading.delete(id));
        return job;
    }
    /** Load a scene again under the same name, for example when its picture changed. */
    async replace(id, scene) {
        this.unload(id);
        await this.load(id, scene);
        if (this.shown === id)
            this.redraw();
    }
    /** Forget a scene and free its memory. */
    unload(id) {
        const scene = this.scenes.get(id);
        this.loading.delete(id);
        if (!scene)
            return;
        scene.textures?.forEach((t) => this.gl?.deleteTexture(t));
        if (scene.video) {
            scene.video.pause();
            scene.video.removeAttribute('src');
            scene.video.load();
            scene.video.remove();
        }
        this.scenes.delete(id);
    }
    has(id) { return this.scenes.has(id); }
    /** Put a loaded scene on screen with no transition. */
    show(id) {
        this.need(id);
        this.stop?.();
        this.at = 0;
        this.play(id);
        this.present(id, CLEAR);
    }
    /**
     * Transition to a loaded scene. Resolves true when it finished, false when another `go`, `show` or `seek`
     * took over. `onCut` runs exactly once, also when the transition is interrupted, so it is safe to change the
     * route in it. The one exception is a `wait` that failed or had not finished yet.
     * Pass a function instead of a name when the name is only known once `wait` is done.
     */
    async go(target, { onCut, onFrame, wait, replay, from: start = 0, speed = 1 } = {}) {
        let id = typeof target === 'string' ? target : target();
        const settle = () => { if (typeof target !== 'string')
            id = target(); };
        if (!wait)
            this.need(id);
        this.stop?.();
        const from = this.shown;
        const calm = this.options.respectReducedMotion !== false && matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (from === null || (from === id && !replay) || calm || !this.gl) {
            if (wait) {
                let current = true;
                const mine = () => { current = false; };
                this.stop = mine;
                try {
                    await wait;
                }
                finally {
                    if (this.stop === mine)
                        this.stop = null;
                }
                if (!current || this.dead)
                    return false;
                settle();
            }
            this.show(id);
            onCut?.();
            return true;
        }
        this.play(from, id);
        this.at = 0;
        return new Promise((resolve, reject) => {
            let ready = !wait;
            let cut = false;
            const doCut = () => { if (!cut) {
                cut = true;
                onCut?.();
            } };
            const finish = () => { cancelAnimationFrame(this.frame); this.stop = null; };
            this.stop = () => { finish(); if (ready)
                doCut(); resolve(false); };
            const mine = this.stop;
            wait?.then(() => { settle(); ready = true; }, (error) => {
                if (this.stop !== mine)
                    return;
                finish();
                this.show(from);
                reject(error);
            });
            const length = () => (this.settings.seconds * 1000) / Math.max(0.01, speed);
            let last = performance.now();
            let progress = Math.min(CUT - 1e-6, Math.max(0, start));
            if (start > CUT) { // from the second half: begin where the same part of the picture is covered
                const { wipe } = stateAt(start, this.settings);
                let [low, high] = [0, CUT - 1e-6];
                for (let i = 0; i < 20; i++) {
                    progress = (low + high) / 2;
                    if (stateAt(progress, this.settings).wipe > wipe)
                        low = progress;
                    else
                        high = progress;
                }
            }
            let held = 0;
            let spent = 0;
            let frames = 0;
            const tick = (now) => {
                const step = Math.max(0, now - last);
                last = now;
                spent += step;
                frames++;
                const before = progress;
                progress += step / length();
                if (before < CUT && progress >= CUT && !(ready && this.scenes.has(id))) {
                    // Covered, but the next page is not here yet: hold, and let the colours drift so it never looks stuck.
                    progress = before;
                    held += step;
                    const covered = stateAt(CUT - 1e-6, this.settings);
                    this.present(from, { ...covered, cycles: covered.cycles + 0.15 * (1 - Math.cos(held / 700)) });
                    this.frame = requestAnimationFrame(tick);
                    return;
                }
                if (before < CUT && progress >= CUT) {
                    if (held)
                        progress = CUT; // start the second half from its beginning
                    const video = this.need(id).video;
                    if (video && from !== id)
                        video.currentTime = 0;
                    this.play(from, id);
                }
                if (progress >= 1) {
                    if (spent / frames > 24 && this.quality > 0.5)
                        this.quality *= 0.8; // slow device: fewer pixels next time
                    this.play(id);
                    this.present(id, CLEAR);
                    onFrame?.(1, CLEAR);
                    doCut();
                    if (this.stop !== mine)
                        return;
                    finish();
                    resolve(true);
                    return;
                }
                const state = stateAt(progress, this.settings);
                this.present(state.incoming ? id : from, state);
                if (state.incoming)
                    doCut();
                if (this.stop !== mine)
                    return; // onCut started something else
                onFrame?.(progress, state);
                this.frame = requestAnimationFrame(tick);
            };
            this.frame = requestAnimationFrame(tick);
        });
    }
    /** Draw one moment between two loaded scenes, from 0 to 1. Use it to tie the effect to scroll or a slider. */
    seek(from, to, progress) {
        this.need(from);
        this.need(to);
        this.stop?.();
        this.play(from, to);
        this.at = progress >= 1 ? 0 : Math.max(0, progress);
        const state = progress >= 1 ? CLEAR : progress <= 0 ? CLEAR : stateAt(progress, this.settings);
        this.present(progress > 0 && state.incoming ? to : from, state);
    }
    /** Change settings at any time, also in the middle of a transition. */
    set(settings) { this.assign(settings); this.redraw(); }
    get() { return { ...this.settings }; }
    /**
     * Draw as if the canvas had this size in CSS pixels, while it keeps its real one. Stretch the canvas to that size
     * with a CSS transform and the picture is cropped and undistorted at every size, without new buffers. That is how
     * a picture grows from a frame to the full screen. Takes effect with the next frame. Null turns it off.
     */
    setShape(shape) { this.shape = shape; }
    /** The shape repeated in the ring. Pass an image or canvas with a transparent background for a logo. */
    setMark(mark) {
        this.markSource = mark;
        if (this.gl)
            this.uploadMark();
        this.redraw();
    }
    /** Put something inside the picture, at a depth of your choice: words that a mountain or a person stands in front of. Null takes it away. */
    setLayer(layer) {
        const same = layer !== null && layer.picture === this.layer?.picture && this.layerTexture !== null;
        this.layer = layer;
        if (this.gl && !same)
            this.uploadLayer();
        this.redraw();
    }
    /**
     * Turn the picture, from -1 to 1 each way. The mouse does this by itself while `parallax` is above 0. Call it to use
     * something else, such as the tilt of a phone. The picture follows softly.
     */
    lean(x, y) {
        const l = this.lean_;
        l.toX = Math.min(1, Math.max(-1, x));
        l.toY = Math.min(1, Math.max(-1, y));
        if (l.frame || this.dead || !this.gl || this.settings.parallax <= 0)
            return;
        l.last = performance.now();
        const step = (now) => {
            const k = 1 - Math.exp(-Math.min(64, now - l.last) / 130);
            l.last = now;
            l.x += (l.toX - l.x) * k;
            l.y += (l.toY - l.y) * k;
            const done = Math.abs(l.toX - l.x) + Math.abs(l.toY - l.y) < 0.002 || this.settings.parallax <= 0;
            if (done) {
                l.x = l.toX;
                l.y = l.toY;
            }
            if (!this.stop)
                this.redraw(); // a running transition draws every frame anyway
            l.frame = done || this.dead ? 0 : requestAnimationFrame(step);
        };
        l.frame = requestAnimationFrame(step);
    }
    pointed = (event) => {
        if (event.pointerType !== 'mouse' || this.settings.parallax <= 0)
            return;
        if (this.options.respectReducedMotion !== false && matchMedia('(prefers-reduced-motion: reduce)').matches)
            return;
        this.lean((event.clientX / innerWidth) * 2 - 1, (event.clientY / innerHeight) * 2 - 1);
    };
    unpointed = () => this.lean(0, 0);
    /** Point the effect at the page content that should blur and zoom with the picture. */
    setContent(content) {
        this.styleContent(CLEAR);
        this.options.content = content;
        this.styleContent(this.state);
    }
    /** Stop everything and free the memory. The object cannot be used after this. */
    destroy() {
        if (this.dead)
            return;
        this.stop?.();
        this.dead = true;
        cancelAnimationFrame(this.ticker);
        clearTimeout(this.again);
        cancelAnimationFrame(this.lean_.frame);
        removeEventListener('pointermove', this.pointed);
        document.documentElement.removeEventListener('pointerleave', this.unpointed);
        this.observer.disconnect();
        this.canvas.removeEventListener('webglcontextlost', this.lost);
        this.canvas.removeEventListener('webglcontextrestored', this.restored);
        this.styleContent(CLEAR);
        for (const id of [...this.scenes.keys()])
            this.unload(id);
        const gl = this.gl;
        if (!gl)
            return;
        this.freeTargets();
        if (this.markTexture)
            gl.deleteTexture(this.markTexture);
        gl.deleteProgram(this.composite.program);
        gl.deleteProgram(this.blur.program);
    }
    // ---- scenes ----
    async fetch(id, scene) {
        const focus = scene.focus ?? [0.5, 0.5];
        let loaded;
        let pixels = null;
        if (isVideo(scene)) {
            const video = await clip(scene.video);
            loaded = { video, focus, aspect: video.videoWidth / ((video.videoHeight * 2) / 3), seen: -1 };
        }
        else {
            const [image, depth] = await Promise.all([picture(scene.image), picture(scene.depth)]);
            if (this.gl)
                pixels = await decoded(scene.image, image);
            const [w, h] = 'naturalWidth' in image ? [image.naturalWidth, image.naturalHeight] : [image.width, image.height];
            loaded = { image, depth, focus, aspect: w / h, seen: -1 };
        }
        if (this.dead) {
            loaded.video?.remove();
            pixels?.close();
            return;
        }
        if (loaded.video && !this.running)
            loaded.video.pause();
        this.scenes.set(id, loaded);
        if (this.gl)
            this.upload(loaded, pixels);
        pixels?.close();
    }
    need(id) {
        if (this.dead)
            throw new Error('depth-map-transition: this transition was destroyed');
        const scene = this.scenes.get(id);
        if (!scene)
            throw new Error(`depth-map-transition: scene "${id}" is not loaded. Await load("${id}", ...) first.`);
        return scene;
    }
    /** Run only the videos that are needed now, and redraw while one of them plays. */
    play(...ids) {
        let any = false;
        for (const [id, { video }] of this.scenes) {
            if (!video)
                continue;
            if (ids.includes(id)) {
                any = true;
                void video.play().catch(() => { });
            }
            else
                video.pause();
        }
        cancelAnimationFrame(this.ticker);
        if (!any)
            return;
        const loop = () => {
            if (!this.stop)
                this.redraw();
            this.ticker = requestAnimationFrame(loop);
        };
        this.ticker = requestAnimationFrame(loop);
    }
    assign(from) {
        const next = { ...this.settings };
        for (const key of Object.keys(DEFAULTS))
            if (from[key] !== undefined)
                next[key] = from[key];
        const s = next;
        if (s.palette.length !== 6 || s.palette.some((c) => !/^#[0-9a-f]{6}$/i.test(c)))
            throw new Error('depth-map-transition: palette needs six #rrggbb colours');
        s.seconds = Math.max(0.05, s.seconds);
        s.softness = Math.min(1, Math.max(0.01, s.softness));
        s.markSpacing = Math.max(4, s.markSpacing);
        s.parallax = Math.min(1, Math.max(0, s.parallax));
        this.settings = s;
    }
    // ---- drawing ----
    redraw() { if (!this.dead && this.shown !== null && this.scenes.has(this.shown))
        this.draw(this.scenes.get(this.shown), this.state); }
    present(id, state) {
        this.shown = id;
        this.state = state;
        this.draw(this.need(id), state);
        this.styleContent(state);
        // Safari can keep the last frame back until something is drawn after it, so a picture that comes to rest is drawn twice
        clearTimeout(this.again);
        this.again = setTimeout(() => this.redraw(), 80);
    }
    styleContent(state) {
        const el = this.options.content;
        if (!el)
            return;
        const unit = Math.max(this.canvas.clientWidth / 1920, this.canvas.clientHeight / 1080);
        const sigma = state.blur * 0.3 * unit;
        el.style.filter = sigma > 0.05 ? `blur(${sigma.toFixed(2)}px)` : '';
        if (this.options.fadeContent) {
            const shown = clamp01((state.wipe - 0.1) / 0.55); // follows the colour: gone once most of the picture is covered
            el.style.opacity = shown < 1 ? shown.toFixed(3) : '';
        }
        if (state.scale > 1.0005) {
            const box = this.canvas.getBoundingClientRect(); // zoom around the middle of the picture, not of the element
            if (!el.style.transform) {
                const own = el.getBoundingClientRect();
                const scaled = own.width / el.offsetWidth || 1; // the page may have scaled the element already
                el.style.transformOrigin = `${(box.left + box.width / 2 - own.left) / scaled}px ${(box.top + box.height / 2 - own.top) / scaled}px`;
            }
            el.style.transform = `scale(${state.scale.toFixed(4)})`;
        }
        else {
            el.style.transform = '';
            el.style.transformOrigin = '';
        }
    }
    draw(scene, s) {
        const { gl, canvas } = this;
        if (!gl) {
            const image = scene.image;
            if (image instanceof HTMLImageElement)
                canvas.style.background = `url("${image.src}") ${scene.focus[0] * 100}% ${scene.focus[1] * 100}% / cover`;
            return;
        }
        if (gl.isContextLost() || !scene.textures || !this.resize(s === CLEAR && !scene.video && !this.shape))
            return;
        const o = this.settings;
        const ratio = this.width / this.canvas.clientWidth;
        const w = this.shape ? Math.max(1, this.shape.width * ratio) : this.width;
        const h = this.shape ? Math.max(1, this.shape.height * ratio) : this.height;
        const focus = this.shape?.focus ?? scene.focus;
        const unit = Math.max(w / 1920, h / 1080);
        const video = scene.video;
        if (video && video.readyState >= 2 && video.currentTime !== scene.seen) {
            scene.seen = video.currentTime;
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, scene.textures[0]);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
        }
        const c = this.composite;
        gl.useProgram(c.program);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, scene.textures[1]);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, this.markTexture);
        const f = (name, value) => gl.uniform1f(c.at[name] ?? null, value);
        gl.uniform1i(c.at.picture ?? null, 0);
        gl.uniform1i(c.at.depth ?? null, 1);
        gl.uniform1i(c.at.mark ?? null, 2);
        gl.activeTexture(gl.TEXTURE3);
        gl.bindTexture(gl.TEXTURE_2D, this.layerTexture ?? this.markTexture);
        gl.uniform1i(c.at.between ?? null, 3);
        f('betweenAt', this.layer && this.layerTexture ? this.layer.depth : -1);
        f('betweenSoft', Math.max(0.001, this.layer?.softness ?? 0.06));
        f('betweenShow', this.layer?.opacity ?? 1);
        gl.uniform2f(c.at.screen ?? null, w, h);
        gl.uniform2f(c.at.focus ?? null, focus[0], focus[1]);
        const turn = this.shape ? 0 : o.parallax * 0.028; // a growing picture has to match the page around it
        const lean = [-this.lean_.x * turn, -this.lean_.y * turn * Math.min(1.6, w / h) * 0.6];
        gl.uniform2f(c.at.lean ?? null, ...lean);
        gl.uniform3fv(c.at['palette[0]'] ?? null, o.palette.flatMap((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)));
        f('unit', unit);
        f('packedVideo', video ? 1 : 0);
        f('aspect', scene.aspect);
        f('wipe', s.wipe);
        f('cycles', s.cycles);
        f('ring', s.ring);
        f('curve', o.depthCurve);
        f('softness', o.softness);
        f('reversed', o.reverse ? 1 : 0);
        f('strength', o.color);
        f('ringAlpha', o.ring);
        f('ringWidth', o.ringWidth);
        f('spacing', o.markSpacing);
        f('useMark', this.markSource === 'bar' ? 0 : 1);
        const sigma = s.blur * 0.3 * unit;
        const plain = sigma < 0.01 && s.scale === 1; // nothing to blur, so the first pass is the picture
        f('direct', plain ? 1 : 0);
        this.pass(plain ? null : this.targets[0].buffer, scene.textures[0]);
        if (plain)
            return;
        const b = this.blur;
        gl.useProgram(b.program);
        gl.uniform1i(b.at.source ?? null, 0);
        gl.uniform1i(b.at.between ?? null, 3);
        gl.uniform1f(b.at.layered ?? null, 0);
        gl.uniform1f(b.at.scale ?? null, 1);
        gl.uniform2f(b.at.step_ ?? null, sigma / w, 0);
        this.pass(this.targets[1].buffer, this.targets[0].texture);
        const layer = this.layerTexture ? this.layer : null;
        gl.uniform1f(b.at.layered ?? null, layer ? 1 : 0);
        gl.uniform2f(b.at.slide ?? null, lean[0] * ((layer?.depth ?? 0) - 0.45), lean[1] * ((layer?.depth ?? 0) - 0.45));
        gl.uniform1f(b.at.scale ?? null, s.scale);
        gl.uniform2f(b.at.step_ ?? null, 0, sigma / h);
        this.pass(null, this.targets[1].texture);
    }
    // ---- WebGL ----
    setup() {
        const gl = this.gl;
        this.composite = this.compile(COMPOSITE);
        this.blur = this.compile(BLUR);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        this.width = this.height = 0;
        this.targets = [];
        this.layerTexture = null; // gone with an old context
        this.uploadMark();
        this.uploadLayer();
    }
    lost = (event) => event.preventDefault();
    restored = () => {
        if (this.dead)
            return;
        this.setup();
        for (const scene of this.scenes.values()) {
            scene.seen = -1;
            this.upload(scene);
        }
        this.redraw();
    };
    compile(fragment) {
        const gl = this.gl;
        const program = gl.createProgram();
        for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]]) {
            const shader = gl.createShader(type);
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            gl.attachShader(program, shader);
            gl.deleteShader(shader);
        }
        gl.bindAttribLocation(program, 0, 'a');
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost())
            throw new Error(`depth-map-transition: ${gl.getProgramInfoLog(program)}`);
        const at = {};
        const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) ?? 0;
        for (let i = 0; i < count; i++) {
            const name = gl.getActiveUniform(program, i)?.name;
            if (name)
                at[name] = gl.getUniformLocation(program, name);
        }
        return { program, at };
    }
    texture(source, w = 1, h = 1) {
        const gl = this.gl;
        const texture = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        if (source)
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        else
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        return texture;
    }
    upload(scene, pixels) {
        scene.textures = [this.texture(pixels ?? scene.image ?? null), this.texture(scene.depth ?? null)];
        if (!scene.image)
            return;
        // smaller copies, so a photo larger than the screen stays smooth instead of shimmering
        const gl = this.gl;
        gl.bindTexture(gl.TEXTURE_2D, scene.textures[0]);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    }
    uploadLayer() {
        const gl = this.gl;
        gl.deleteTexture(this.layerTexture);
        this.layerTexture = null;
        if (!this.layer)
            return;
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); // or its edges turn dark
        this.layerTexture = this.texture(this.layer.picture);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    }
    uploadMark() {
        const gl = this.gl;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 128;
        const x = canvas.getContext('2d');
        x.fillStyle = '#fff';
        const mark = this.markSource;
        if (mark === 'dot') {
            x.beginPath();
            x.arc(64, 64, 28, 0, 7);
            x.fill();
        }
        else if (mark === 'plus') {
            x.fillRect(54, 28, 20, 72);
            x.fillRect(28, 54, 72, 20);
        }
        else if (typeof mark !== 'string') {
            const m = mark;
            const w = Number(m.naturalWidth || m.videoWidth || m.width) || 128;
            const h = Number(m.naturalHeight || m.videoHeight || m.height) || 128;
            const z = 88 / Math.max(w, h);
            x.drawImage(mark, 64 - (w * z) / 2, 64 - (h * z) / 2, w * z, h * z);
        }
        if (!this.markTexture || !gl.isTexture(this.markTexture))
            this.markTexture = gl.createTexture();
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, this.markTexture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    }
    /**
     * Match the drawing size to the element. A photo at rest is drawn once, so it gets every pixel of the screen.
     * Moving pictures get fewer. Returns false while the canvas has no size.
     */
    resize(calm) {
        const gl = this.gl;
        const { clientWidth, clientHeight } = this.canvas;
        if (!clientWidth || !clientHeight)
            return false;
        const long = Math.max(clientWidth, clientHeight);
        const ratio = calm
            ? Math.min(devicePixelRatio || 1, this.options.maxPixelRatio ?? 3, 3840 / long)
            : this.quality * Math.min(devicePixelRatio || 1, this.options.maxPixelRatio ?? 2, 2560 / long);
        const w = Math.max(1, Math.round(clientWidth * ratio));
        const h = Math.max(1, Math.round(clientHeight * ratio));
        if (w === this.width && h === this.height)
            return true;
        this.width = this.canvas.width = w;
        this.height = this.canvas.height = h;
        this.freeTargets();
        this.targets = [0, 1].map(() => {
            const texture = this.texture(null, w, h);
            const buffer = gl.createFramebuffer();
            gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
            return { texture, buffer };
        });
        return true;
    }
    freeTargets() {
        for (const t of this.targets) {
            this.gl?.deleteTexture(t.texture);
            this.gl?.deleteFramebuffer(t.buffer);
        }
        this.targets = [];
    }
    pass(target, source) {
        const gl = this.gl;
        gl.bindFramebuffer(gl.FRAMEBUFFER, target);
        gl.viewport(0, 0, this.width, this.height);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, source);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
}
