// One set of curves and helpers for every movement in the app.
export const EASE = 'cubic-bezier(.2,.8,.2,1)', OUT = 'cubic-bezier(.4,0,1,1)';
export const SPRING = 'linear(0,.009,.035 2.1%,.141,.281 6.7%,.723 12.9%,.938 16.7%,1.017,1.077,1.121,1.149 24.3%,1.159,1.163,1.161,1.154 29.9%,1.129 32.8%,1.051 39.6%,1.017 43.1%,.991,.977 51%,.974 53.8%,.975 57.1%,.997 69.8%,1.003 76.9%,1.004 83.8%,1)';
const still = matchMedia('(prefers-reduced-motion: reduce)');
export const calm = () => still.matches || document.hidden;
const animate = (el, frames, opt) => (calm() || !el.animate ? { finished: Promise.resolve(), cancel() {} } : el.animate(frames, opt));

/** Plays an exit and removes the element afterwards. */
export function leave(el, frames = [{}, { opacity: 0, scale: 0.97 }], ms = 130) {
  el.style.pointerEvents = 'none'; el.inert = true;
  return animate(el, frames, { duration: ms, easing: OUT, fill: 'forwards' }).finished.catch(() => {}).then(() => el.remove());
}
/** New content slides in from the side it lives on. dir: 1 from the right, -1 from the left, 0 from below. */
export function slide(el, dir = 0) { animate(el, [{ opacity: 0, translate: dir ? `${dir * 22}px 0` : '0 8px' }, { opacity: 1, translate: '0 0' }], { duration: 320, easing: EASE }); }

/** Animates the height of a box while its content changes. */
export function morph(el, change) {
  const from = el.offsetHeight; change(); const to = el.offsetHeight;
  if (Math.abs(from - to) > 2) animate(el, [{ height: `${from}px`, overflow: 'clip' }, { height: `${to}px`, overflow: 'clip' }], { duration: 300, easing: EASE });
}

/** Lets items glide to their new places when a list changes. Children need data-key. */
export function flip(box, change) {
  const old = new Map([...box.children].filter((c) => c.dataset.key).map((c) => [c.dataset.key, c.getBoundingClientRect()]));
  change();
  if (calm() || !old.size) return;
  let fresh = 0;
  for (const c of box.children) {
    if (!c.dataset.key) continue; const a = old.get(c.dataset.key), b = c.getBoundingClientRect();
    if (!a) animate(c, [{ opacity: 0, scale: 0.94, translate: '0 10px' }, { opacity: 1, scale: 1, translate: '0 0' }], { duration: 380, delay: Math.min(fresh++, 8) * 35, easing: EASE, fill: 'backwards' });
    else if (Math.abs(a.left - b.left) + Math.abs(a.top - b.top) > 1) animate(c, [{ translate: `${a.left - b.left}px ${a.top - b.top}px` }, { translate: '0 0' }], { duration: 420, easing: EASE });
  }
}

/** A soft highlight that follows the pointer from item to item instead of blinking on each one. */
export function glide(box, selector) {
  const pill = document.createElement('span'); pill.className = 'glide'; pill.setAttribute('aria-hidden', 'true'); let on = null;
  const to = (el) => {
    if (!el) { on = null; pill.style.opacity = 0; return; } if (el === on) return;
    if (!pill.isConnected) box.prepend(pill);
    const jump = !on || !on.isConnected; on = el;
    if (jump) pill.style.transition = 'opacity .15s';
    Object.assign(pill.style, { transform: `translate(${el.offsetLeft}px,${el.offsetTop}px)`, width: `${el.offsetWidth}px`, height: `${el.offsetHeight}px` });
    if (jump) { pill.offsetWidth; pill.style.transition = ''; } pill.style.opacity = 1;
  };
  box.classList.add('gliding');
  box.addEventListener('pointerover', (e) => to(e.target.closest(selector))); box.addEventListener('pointerleave', () => to(null));
  box.addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible')) to(e.target.closest(selector)); });
  return { reset: () => to(null), to };
}

/** Counts up to a number. */
export function count(el, to, ms = 900) {
  if (calm()) { el.textContent = to; return; }
  const t0 = performance.now(); el.textContent = 0;
  const tick = (now) => { const p = Math.min(1, (now - t0) / ms); el.textContent = Math.round(to * (1 - (1 - p) ** 4)); if (p < 1 && el.isConnected !== false) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}

/** Changes the page. When both sides name a "hero", one picture grows into the other. */
let moving = null;
export function page(change, { hero, target, back } = {}) {
  if (calm() || !document.startViewTransition) { change(); return; }
  moving?.skipTransition(); document.documentElement.dataset.nav = back ? 'back' : 'on';
  if (hero) hero.style.viewTransitionName = 'hero';
  const vt = document.startViewTransition(() => { if (hero) hero.style.viewTransitionName = ''; change(); const el = hero && target?.(); if (el) el.style.viewTransitionName = 'hero'; });
  moving = vt; vt.ready.catch(() => {});
  vt.finished.finally(() => { if (moving === vt) moving = null; const el = target?.(); if (el) el.style.viewTransitionName = ''; }).catch(() => {});
}
/** Repaints everything inside a circle that opens from a point: used for the theme. */
export function reveal(x, y, change) {
  if (calm() || !document.startViewTransition) { change(); return; }
  const root = document.documentElement; root.classList.add('revealing');
  const vt = document.startViewTransition(change), r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  vt.ready.then(() => root.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] }, { duration: 520, easing: 'cubic-bezier(.4,0,.2,1)', pseudoElement: '::view-transition-new(root)' })).catch(() => {});
  vt.finished.finally(() => root.classList.remove('revealing')).catch(() => {});
}
export { animate };
