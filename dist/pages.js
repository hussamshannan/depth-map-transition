import { DepthTransition, bezier, readPicture } from './index.js';
const grow = bezier(0.42, 0, 0.1, 1); // about half open at the cut, so the picture grows through the colours
const lerp = (a, b, t) => a + (b - a) * t;
/** What a picture or canvas shows now, on a canvas of its own that stays where it is put. */
function still(source, z) {
    const [w, h] = source instanceof HTMLImageElement ? [source.naturalWidth, source.naturalHeight] : [source.width, source.height];
    const fit = Math.min(1, 3840 / Math.max(w, h));
    const copy = document.createElement('canvas');
    copy.width = Math.max(1, Math.round(w * fit));
    copy.height = Math.max(1, Math.round(h * fit));
    copy.getContext('2d')?.drawImage(source, 0, 0, copy.width, copy.height);
    copy.setAttribute('aria-hidden', 'true');
    copy.setAttribute('data-depth-map-transition', '');
    copy.style.cssText = `position:fixed;margin:0;padding:0;border:0;max-width:none;max-height:none;object-fit:cover;pointer-events:none;z-index:${z}`;
    return copy;
}
const TOP = '2147483000';
const place = (b) => ({ left: `${b.left}px`, top: `${b.top}px`, width: `${b.width}px`, height: `${b.height}px` });
/** Take a layer away. Safari does not refresh a canvas that is fully covered, so it never goes from solid to gone at once. */
function lift(layer, duration) {
    const gone = () => layer.remove();
    layer.animate([{ opacity: 0.99 }, { opacity: 0.9, offset: 0.25 }, { opacity: 0 }], { duration, fill: 'forwards' }).finished.then(gone, gone);
}
const bare = (url) => url.origin + url.pathname + url.search;
export class DepthPages {
    stage;
    /** Turn the effect between pages on or off at any time. */
    play;
    /** Resolves when the first picture is on screen. */
    ready;
    options;
    selector;
    html = new Map();
    recent = [];
    ownCanvas = null;
    speaker;
    restoration;
    container;
    url = new URL(location.href);
    trip = null;
    next = null;
    timer;
    watcher = null;
    /** The picture this page should have on this screen. */
    wanted = null;
    constructor(options = {}) {
        this.options = options;
        this.play = options.play ?? true;
        this.selector = options.container ?? '[data-depth-page]';
        const container = document.querySelector(this.selector);
        if (!container)
            throw new Error(`depth-map-transition: this page has no ${this.selector}`);
        this.container = container;
        let canvas = typeof options.canvas === 'string' ? document.querySelector(options.canvas) : options.canvas;
        if (!canvas) {
            canvas = document.createElement('canvas');
            canvas.setAttribute('aria-hidden', 'true');
            canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block;z-index:-1;pointer-events:none';
            document.body.prepend(canvas);
            this.ownCanvas = canvas;
        }
        if (container.contains(canvas))
            throw new Error('depth-map-transition: the canvas must be outside the part of the page that changes');
        this.stage = new DepthTransition(canvas, { fadeContent: true, ...options, content: container });
        if (options.mark)
            this.stage.setMark(options.mark);
        this.speaker = document.createElement('div'); // tells screen readers that the page changed
        this.speaker.setAttribute('aria-live', 'polite');
        this.speaker.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';
        document.body.append(this.speaker);
        this.restoration = history.scrollRestoration;
        history.scrollRestoration = 'manual';
        const saved = history.state?.depthScroll;
        if (saved)
            scrollTo({ top: saved, behavior: 'instant' });
        addEventListener('click', this.click);
        addEventListener('popstate', this.pop);
        addEventListener('pagehide', this.remember);
        addEventListener('scroll', this.scrolled, { passive: true });
        addEventListener('resize', this.fit);
        document.addEventListener('pointerover', this.near);
        document.addEventListener('focusin', this.near);
        this.current();
        this.watch();
        const first = this.sceneOf(container, this.url);
        this.wanted = first?.id ?? null;
        this.ready = this.begin(first);
        this.ready.catch((error) => console.error(error));
    }
    async begin(first) {
        await null; // let the caller keep the object before its onEnter runs
        this.options.onEnter?.({ url: this.url, container: this.container }, null);
        if (!first)
            return;
        const still = first.still && `${first.id} still`;
        if (still) {
            await this.stage.load(still, first.still);
            if (this.stage.current === null)
                this.stage.show(still);
        }
        await this.load(first);
        if (this.stage.current === null || this.stage.current === still)
            this.stage.show(first.id);
        if (still && this.stage.current !== still)
            this.stage.unload(still);
        this.used(first.id);
    }
    /** Load what a page shows: its video, or the still picture when a video is not possible or not wanted. */
    async load({ id, source, still }) {
        const calm = this.options.respectReducedMotion !== false && matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (!still)
            return this.stage.load(id, source);
        if (calm || !this.stage.supported)
            return this.stage.load(id, still);
        try {
            await this.stage.load(id, source);
        }
        catch {
            await this.stage.load(id, still);
        }
    }
    /** True while a page change is under way. */
    get running() { return this.trip !== null; }
    /** Go to another page of the site from code. Pass an image of the next page and it grows to the full screen, as with `data-depth-expand`. */
    go(to, { play, picture } = {}) {
        const url = new URL(to, location.href);
        if (url.origin !== location.origin) {
            location.assign(url);
            return Promise.resolve();
        }
        return this.travel({ url, push: true, scroll: null, play, picture });
    }
    /** Fetch a page and its picture early. */
    async prefetch(to) {
        const page = await this.page(new URL(to, location.href));
        if (page.scene)
            await this.load(page.scene);
    }
    /** Stop catching links and free everything. The page stays as it is. */
    destroy() {
        removeEventListener('click', this.click);
        removeEventListener('popstate', this.pop);
        removeEventListener('pagehide', this.remember);
        removeEventListener('scroll', this.scrolled);
        removeEventListener('resize', this.fit);
        clearTimeout(this.timer);
        document.removeEventListener('pointerover', this.near);
        document.removeEventListener('focusin', this.near);
        this.watcher?.disconnect();
        history.scrollRestoration = this.restoration;
        this.next = null;
        this.stage.destroy();
        this.ownCanvas?.remove();
        this.speaker.remove();
    }
    /** The screen was resized or turned: a `<picture>` may now ask for another file. */
    fit = () => {
        if (this.trip)
            return; // looked at again when the page change is over
        const scene = this.sceneOf(this.container, this.url);
        if (!scene || scene.id === this.wanted)
            return;
        this.wanted = scene.id;
        this.load(scene).then(() => {
            if (this.trip || this.wanted !== scene.id)
                return;
            this.stage.show(scene.id);
            this.used(scene.id);
        }).catch((error) => console.error(error));
    };
    // ---- links and history ----
    /** Get the page behind a growing picture as it comes into view, so the effect can start with the click. */
    watch() {
        this.watcher?.disconnect();
        if (this.options.prefetch === false || !('IntersectionObserver' in window))
            return;
        this.watcher = new IntersectionObserver((entries, watcher) => {
            for (const { isIntersecting, target } of entries) {
                if (!isIntersecting)
                    continue;
                watcher.unobserve(target);
                const found = this.address(target);
                if (found)
                    this.prefetch(found.url).catch(() => { });
            }
        }, { rootMargin: '25%' });
        for (const link of this.container.querySelectorAll('a[data-depth-expand]'))
            this.watcher.observe(link);
    }
    /** The address behind a link we should handle, or null to leave it to the browser. */
    address(target) {
        const link = target instanceof Element ? target.closest('a[href]') : null;
        if (!link || link.hasAttribute('download') || link.closest('[data-depth-ignore]'))
            return null;
        if (link.target && link.target !== '_self')
            return null;
        const url = new URL(link.href, location.href);
        if (url.origin !== location.origin || !/^https?:$/.test(url.protocol))
            return null;
        if (bare(url) === bare(this.url) && url.hash)
            return null; // a jump inside this page
        return { url, link };
    }
    click = (event) => {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
            return;
        const found = this.address(event.target);
        if (!found)
            return;
        event.preventDefault();
        if (bare(found.url) === bare(this.url) && !this.trip) {
            scrollTo({ top: 0, behavior: 'smooth' });
            return;
        }
        const own = found.link.getAttribute('data-depth-play');
        const picture = found.link.hasAttribute('data-depth-expand') ? found.link.querySelector('img') : null;
        void this.travel({ url: found.url, push: true, scroll: null, play: own === null ? undefined : own !== 'false', picture });
    };
    near = (event) => {
        if (this.options.prefetch === false)
            return;
        const found = this.address(event.target);
        if (found && bare(found.url) !== bare(this.url))
            this.prefetch(found.url).catch(() => { });
    };
    pop = (event) => {
        const url = new URL(location.href);
        const scroll = event.state?.depthScroll ?? 0;
        if (!this.trip && bare(url) === bare(this.url)) { // back or forward between two places on one page
            this.url = url;
            this.scroll(url, event.state ? scroll : null);
            return;
        }
        if (this.trip)
            this.trip.push = false; // the address already moved on, so do not add to it
        void this.travel({ url, push: false, scroll });
    };
    /** Keep the scroll position with the history entry. By the time "back" is pressed it is too late to ask. */
    remember = () => {
        if (this.trip)
            return;
        try {
            history.replaceState({ ...history.state, depthScroll: scrollY }, '');
        }
        catch { /* Safari limits how often */ }
    };
    scrolled = () => { clearTimeout(this.timer); this.timer = setTimeout(this.remember, 250); };
    // ---- changing pages ----
    async travel(trip) {
        if (this.trip) {
            this.next = trip;
            return;
        } // never cut a running transition short: the last click goes next
        if (trip.push)
            this.remember();
        this.trip = trip;
        const from = this.url;
        this.options.onLeave?.({ url: from, container: this.container }, trip.url);
        let page;
        let done = false;
        const commit = () => { if (!done) {
            done = true;
            this.commit(page, trip, from);
        } };
        const arrive = this.page(trip.url).then(async (p) => {
            page = p;
            await Promise.all([p.scene && this.load(p.scene), ...p.styles.map(addStyle)]);
            if (p.scene)
                this.used(p.scene.id);
        });
        try {
            const play = trip.play ?? (typeof this.play === 'function' ? this.play(from, trip.url) : this.play);
            if (play) {
                const picture = trip.picture && this.growable(trip.picture) ? trip.picture : null;
                const soon = picture && await Promise.race([arrive.then(() => true), new Promise((r) => setTimeout(r, 120, false))]);
                if (picture && soon && page.scene)
                    await this.open(picture, page.scene, commit);
                else {
                    if (picture)
                        await this.expand(picture, arrive, () => page); // still loading: grow first, so the click is answered
                    // The picture's name is only known once the page is here, so cover first and settle the name on arrival.
                    await this.cover(arrive, () => page, commit);
                }
                await arrive;
            }
            else {
                await arrive;
                if (page.scene)
                    this.stage.show(page.scene.id);
            }
            commit();
        }
        catch (error) {
            if (this.next === null) { // not a page we can swap in, or the network failed: let the browser have it
                if (trip.push)
                    location.assign(trip.url);
                else
                    location.reload();
                return;
            }
        }
        this.trip = null;
        this.options.onDone?.({ url: this.url, container: this.container });
        const next = this.next;
        this.next = null;
        this.fit();
        if (!next)
            this.remember();
        if (next && bare(next.url) !== bare(this.url))
            await this.travel(next);
    }
    growable(picture) {
        const calm = this.options.respectReducedMotion !== false && matchMedia('(prefers-reduced-motion: reduce)').matches;
        const box = picture.getBoundingClientRect();
        return !calm && this.stage.supported && this.stage.current !== null && box.width > 0 && box.height > 0 && picture.complete && picture.naturalWidth > 0;
    }
    /**
     * Play the effect inside the picture of a link while it grows to the full screen. The canvas itself takes the place
     * of the picture. The old page stays around it until it is covered, and the new page is swapped in at the end.
     */
    async open(picture, scene, commit) {
        const { stage } = this;
        const { canvas } = stage;
        const box = picture.getBoundingClientRect();
        const css = canvas.style.cssText;
        const aim = scene.source.focus ?? [0.5, 0.5];
        const own = getComputedStyle(picture).objectPosition.split(' ').map((v) => (v.endsWith('%') ? parseFloat(v) / 100 : 0.5));
        const at = (t) => {
            const e = grow(t);
            const [w, h] = [canvas.offsetWidth, canvas.offsetHeight];
            return {
                x: lerp(box.left, 0, e), y: lerp(box.top, 0, e), width: lerp(box.width, w, e), height: lerp(box.height, h, e),
                focus: [lerp(own[0] ?? 0.5, aim[0], e), lerp(own[1] ?? 0.5, aim[1], e)],
            };
        };
        const fit = (g) => { canvas.style.transform = `translate(${g.x}px, ${g.y}px) scale(${g.width / canvas.offsetWidth}, ${g.height / canvas.offsetHeight})`; };
        // The canvas leaves its place behind the page, so a still of the old picture stays there.
        stage.show(stage.current);
        const under = still(canvas, getComputedStyle(canvas).zIndex);
        Object.assign(under.style, place(canvas.getBoundingClientRect()));
        canvas.before(under);
        const old = this.container;
        stage.setContent(null);
        try {
            let drawn = at(0);
            stage.setShape(drawn);
            stage.show(scene.id);
            canvas.style.transformOrigin = '0 0';
            canvas.style.zIndex = TOP;
            fit(drawn);
            const speed = this.options.expandSeconds ? stage.get().seconds / this.options.expandSeconds : 1;
            // Each frame is drawn for one size and then put there, so the two never disagree.
            await stage.go(scene.id, { replay: true, speed, onFrame: (t) => { fit(drawn); drawn = at(t); stage.setShape(drawn); } });
        }
        finally {
            stage.setShape(null);
            canvas.style.cssText = css;
            under.remove();
            stage.setContent(old);
        }
        // The picture is at rest now. A still of it covers the swap and fades, so only the text appears.
        stage.show(scene.id);
        const over = still(canvas, TOP);
        Object.assign(over.style, place(canvas.getBoundingClientRect()));
        document.body.append(over);
        try {
            commit();
        }
        finally {
            lift(over, 450);
        }
    }
    /** For a page that is still loading: grow a copy of the picture, then hand over to the same picture on the canvas. */
    async expand(picture, arrive, page) {
        const box = picture.getBoundingClientRect();
        const screen = this.stage.canvas.getBoundingClientRect();
        const { objectPosition } = getComputedStyle(picture);
        const copy = still(picture, TOP); // a canvas, because an <img> can miss a frame while it decodes a larger size
        Object.assign(copy.style, place(screen), { objectPosition });
        const duration = 900;
        const old = this.container;
        let handed = false;
        try {
            document.body.append(copy);
            const start = performance.now();
            const growing = copy.animate([place(box), place(screen)], { duration, easing: 'cubic-bezier(.76, 0, .18, 1)' });
            // The next page may crop the picture around another point: move there as soon as that is known.
            const aimed = arrive.then(() => {
                const [x, y] = page()?.scene?.source.focus ?? [0.5, 0.5];
                copy.style.objectPosition = `${x * 100}% ${y * 100}%`;
                return copy.animate([{ objectPosition }, { objectPosition: copy.style.objectPosition }], { duration: Math.max(200, duration - (performance.now() - start)), easing: 'ease-in-out' }).finished;
            });
            await Promise.all([growing.finished, aimed]);
            const scene = page()?.scene;
            if (scene) {
                old.style.visibility = 'hidden'; // it is replaced at the cut
                this.stage.show(scene.id);
                handed = true;
            }
        }
        finally {
            if (handed)
                lift(copy, 180);
            else {
                copy.remove();
                old.style.visibility = '';
            }
        }
    }
    /** Play the effect towards a page that may still be loading. */
    async cover(arrive, page, commit) {
        const here = this.stage.current;
        if (here === null) {
            await arrive;
            const s = page().scene;
            if (s)
                this.stage.show(s.id);
            commit();
            return;
        }
        let target = here;
        const settled = arrive.then(() => { target = page().scene?.id ?? here; });
        await this.stage.go(() => target, { wait: settled, replay: true, from: this.stage.progress, onCut: commit });
    }
    commit(page, trip, from) {
        const url = new URL(page.url); // after redirects
        url.hash = trip.url.hash;
        if (trip.push)
            history.pushState({ depthScroll: 0 }, '', url);
        this.url = url;
        const old = this.container;
        this.container = document.adoptNode(page.container);
        this.wanted = page.scene?.id ?? null;
        old.replaceWith(this.container);
        document.title = page.title;
        if (page.lang)
            document.documentElement.lang = page.lang;
        this.current();
        this.watch();
        this.scroll(url, trip.scroll);
        this.stage.setContent(this.container);
        if (!this.container.hasAttribute('tabindex'))
            this.container.tabIndex = -1;
        this.container.style.outline = 'none';
        this.container.focus({ preventScroll: true }); // keyboard users continue at the top of the new page
        this.speaker.textContent = page.title;
        this.options.onEnter?.({ url: this.url, container: this.container }, from);
    }
    scroll(url, saved) {
        const spot = saved === null && url.hash ? document.getElementById(decodeURIComponent(url.hash.slice(1))) : null;
        if (spot)
            spot.scrollIntoView({ behavior: 'instant' });
        else
            scrollTo({ top: saved ?? 0, behavior: 'instant' });
    }
    /** Mark the links to this page, in menus that stay in place. */
    current() {
        const links = [...document.querySelectorAll('a[href]')].filter((link) => !this.container.contains(link));
        const here = (link, read) => read(new URL(link.href, location.href)) === read(this.url);
        // Shared links often carry extra parameters. If no link has the same ones, the page itself decides.
        const read = links.some((link) => here(link, bare)) ? bare : (url) => url.origin + url.pathname;
        for (const link of links) {
            if (here(link, read))
                link.setAttribute('aria-current', 'page');
            else if (link.getAttribute('aria-current') === 'page')
                link.removeAttribute('aria-current');
        }
    }
    // ---- reading pages ----
    async page(url) {
        const key = bare(url);
        let job = this.html.get(key);
        if (!job) {
            job = fetch(key, { headers: { accept: 'text/html' }, credentials: 'same-origin' }).then(async (response) => {
                const type = response.headers.get('content-type') ?? '';
                const at = new URL(response.url || key);
                if (!response.ok || !type.includes('text/html') || at.origin !== location.origin)
                    throw new Error(`depth-map-transition: ${key} cannot be swapped in`);
                return { text: await response.text(), url: at };
            });
            this.html.set(key, job);
            job.catch(() => this.html.delete(key));
            if (this.html.size > 20)
                this.html.delete(this.html.keys().next().value);
        }
        const { text, url: at } = await job;
        const doc = new DOMParser().parseFromString(text, 'text/html');
        const container = doc.querySelector(this.selector);
        if (!container)
            throw new Error(`depth-map-transition: ${key} has no ${this.selector}`);
        const styles = [...doc.querySelectorAll('link[rel~="stylesheet"][href]')].map((l) => new URL(l.getAttribute('href'), at).href);
        return { url: at, title: doc.title, lang: doc.documentElement.lang, container, scene: this.sceneOf(container, at), styles };
    }
    sceneOf(container, base) {
        const element = container.querySelector('picture[data-depth-scene]');
        if (element) {
            const found = readPicture(element, base);
            if (!found)
                return null;
            const { scene, still } = found;
            return { id: `${'video' in scene ? scene.video : scene.image} ${scene.focus ?? ''}`, source: scene, still };
        }
        const read = (name) => { const v = container.getAttribute(`data-depth-${name}`); return v ? new URL(v, base).href : null; };
        const point = container.getAttribute('data-depth-focus')?.trim().split(/[\s,]+/).map(Number);
        const focus = point?.length === 2 && point.every(Number.isFinite) ? [point[0], point[1]] : undefined;
        const video = read('video');
        const image = read('image');
        const depth = read('map');
        if (video)
            return { id: `${video} ${focus ?? ''}`, source: { video, focus }, still: image && depth ? { image, depth, focus } : undefined };
        if (image && depth)
            return { id: `${image} ${focus ?? ''}`, source: { image, depth, focus } };
        return null;
    }
    /** Keep the pictures used last, forget the rest. */
    used(id) {
        const at = this.recent.indexOf(id);
        if (at >= 0)
            this.recent.splice(at, 1);
        this.recent.push(id);
        while (this.recent.length > Math.max(2, this.options.keep ?? 6)) {
            const old = this.recent.find((r) => r !== this.stage.current && r !== id);
            if (old === undefined)
                return;
            this.recent.splice(this.recent.indexOf(old), 1);
            this.stage.unload(old);
        }
    }
}
/** Load a stylesheet the new page needs and this one does not have yet. */
function addStyle(href) {
    if ([...document.styleSheets].some((s) => s.href === href))
        return;
    if ([...document.querySelectorAll('link[rel~="stylesheet"]')].some((l) => l.href === href))
        return;
    return new Promise((resolve) => {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = href;
        link.onload = link.onerror = () => resolve();
        document.head.append(link);
    });
}
/** Start continuous page changes. Call it once per visit, from a script outside the part that changes. */
export function startPages(options) { return new DepthPages(options); }
