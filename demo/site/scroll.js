/*
 * Smooth scrolling with GSAP's ScrollSmoother. The page works without it: phones keep their own scrolling, and so do
 * visitors who prefer less motion or whose browser cannot reach the CDN.
 */
const CDN = 'https://cdn.jsdelivr.net/npm/gsap@3.15.1/dist/';
const wanted = !matchMedia('(prefers-reduced-motion: reduce), (hover: none) and (pointer: coarse)').matches;
const add = (name) => new Promise((resolve, reject) => {
  document.head.append(Object.assign(document.createElement('script'), { src: `${CDN}${name}.min.js`, async: false, onload: resolve, onerror: reject }));
});

let smoother = null;
let words = null;

/** The huge words are the farthest layer: the first drifts slower than the page, the last rises into place. */
function drift() {
  const { gsap } = window;
  words?.revert();
  words = gsap.context(() => {
    const vw = (n) => () => (innerWidth * n) / 100;
    const move = (target, from, to, end) => gsap.utils.toArray(target).forEach((el) => gsap.fromTo(el, { y: vw(from) }, {
      y: vw(to), ease: 'none', scrollTrigger: { trigger: el, start: 'top bottom', end, scrub: true, invalidateOnRefresh: true },
    }));
    move('.one', -9, 11, 'bottom top');
    move('.two', -12, 0, 'bottom bottom');
  });
}

/** A new page is in place: measure it and go straight to its position, without gliding there from the old one. */
export function enter() {
  if (!smoother) return;
  drift();
  window.ScrollTrigger.refresh();
  smoother.scrollTop(history.state?.depthScroll ?? 0);
}

/** Stop a glide, so a picture that was clicked grows from where it is. */
export function hold() { smoother?.scrollTop(smoother.scrollTop()); }

/** Pictures further down load early. The browser cannot see them coming inside the smooth layer. */
export function early() { if (smoother) for (const image of document.querySelectorAll('.go img')) image.loading = 'eager'; }

export async function smooth() {
  if (!wanted) return;
  try { await Promise.all(['gsap', 'ScrollTrigger', 'ScrollSmoother'].map(add)); } catch { return; }
  const { gsap, ScrollTrigger, ScrollSmoother } = window;
  gsap.registerPlugin(ScrollTrigger, ScrollSmoother);
  const top = scrollY;
  document.documentElement.classList.add('smooth');
  smoother = ScrollSmoother.create({ wrapper: '#smooth-wrapper', content: '#smooth-content', smooth: 1.2 });
  drift();
  ScrollTrigger.refresh();
  smoother.scrollTop(top);
  window.smoother = smoother; // to try things in the console
}
