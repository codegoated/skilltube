// Buttons, menus, tabs, switches, dialogs and messages.
import { t } from '/i18n.js';
import { $, h, icon } from '/dom.js';
import { animate, calm, EASE, glide, leave, SPRING } from '/motion.js';

export async function api(path, { method = 'GET', body, signal } = {}) {
  const res = await fetch(`/api${path}`, { method, signal, headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(j.error || `Error ${res.status}`), { code: j.code });
  return j;
}
export function toast(text, { bad, action, icon: ic } = {}) {
  const box = $('#toasts'), el = h('div.toast', { class: bad ? 'bad' : '' }, icon(ic || (bad ? 'warn' : 'check')), h('span', null, text), action && h('button', { onclick: () => { bye(); action[1](); } }, action[0]));
  let timer; const bye = () => { clearTimeout(timer); leave(el, [{}, { opacity: 0, translate: '0 10px', scale: 0.95 }], 160); };
  const wait = () => { timer = setTimeout(bye, bad || action ? 6500 : 2400); };
  for (const old of box.children) leave(old, [{}, { opacity: 0, translate: '0 -8px', scale: 0.95 }], 120);
  box.append(el); animate(el, [{ opacity: 0, translate: '0 18px', scale: 0.92 }, { opacity: 1, translate: '0 0', scale: 1 }], { duration: 520, easing: SPRING });
  el.onpointerenter = () => clearTimeout(timer); el.onpointerleave = wait; wait();
}
export const fail = (e) => { if (e.name !== 'AbortError') toast(t(e.message), { bad: true }); };
/** Runs something from a button: it shows it is working, and shakes if it fails. */
export async function doing(btn, fn) {
  if (btn.classList.contains('working')) return; const tick = setTimeout(() => btn.classList.add('working'), 120); btn.disabled = true;
  try { return await fn(); }
  catch (e) { fail(e); animate(btn, [{ translate: '0' }, { translate: '-5px' }, { translate: '5px' }, { translate: '-3px' }, { translate: '0' }], { duration: 320, easing: 'ease-out' }); }
  finally { clearTimeout(tick); btn.classList.remove('working'); btn.disabled = false; }
}
/** Copies and turns the button's icon into a check for a moment. */
export async function copyTo(btn, text) {
  try { await navigator.clipboard.writeText(text); } catch (e) { return fail(e); }
  const old = btn.querySelector('svg.i'); if (!old || btn.dataset.done) return; btn.dataset.done = 1;
  const ok = icon('check'); ok.classList.add('drawn'); old.replaceWith(ok); const tip = btn.dataset.tip; if (tip) { btn.dataset.tip = t('Copied'); showTip(btn); }
  setTimeout(() => { ok.replaceWith(old); delete btn.dataset.done; if (tip) btn.dataset.tip = tip; }, 1300);
}
export const save = (href) => { const a = h('a', { href, download: '' }); document.body.append(a); a.click(); a.remove(); };

// ---- menus ----
export let closeMenus = () => {};
export function menu(anchor, items) {
  if (anchor.getAttribute('aria-expanded') === 'true') { closeMenus(); return; }
  closeMenus();
  const box = h('div.menu', { role: 'menu' }, items.map((o, i) => h('button', { role: 'menuitem', style: `--i:${Math.min(i, 9)}`, class: o.bad ? 'bad' : '', onclick: () => { closeMenus(); o.run(); } },
    'on' in o ? h('span.tick', null, o.on ? icon('check') : '') : o.icon ? icon(o.icon) : null, h('span.grow', null, o.label, o.sub && h('small', null, o.sub)))));
  document.body.append(box); anchor.setAttribute('aria-expanded', 'true'); glide(box, 'button');
  const r = anchor.getBoundingClientRect(), b = { width: box.offsetWidth, height: box.offsetHeight }, up = r.bottom + b.height + 12 > innerHeight && r.top > b.height, x = Math.max(8, Math.min(r.left, innerWidth - b.width - 8));
  Object.assign(box.style, { left: `${x}px`, top: `${up ? r.top - b.height - 6 : r.bottom + 6}px`, transformOrigin: `${Math.min(b.width, Math.max(0, r.left + r.width / 2 - x))}px ${up ? '100%' : '0'}` });
  box.style.setProperty('--dy', up ? '6px' : '-6px'); box.querySelector('.tick svg')?.closest('button').scrollIntoView({ block: 'nearest' });
  const all = [...box.querySelectorAll('button')], away = (e) => { if (!box.contains(e.target) && !anchor.contains(e.target)) closeMenus(); };
  const keys = (e) => {
    const i = all.indexOf(document.activeElement), to = (n) => { e.preventDefault(); all[(n + all.length) % all.length].focus(); };
    if (e.key === 'Escape') { e.stopPropagation(); closeMenus(); anchor.focus(); } else if (e.key === 'ArrowDown') to(i + 1); else if (e.key === 'ArrowUp') to(i < 0 ? -1 : i - 1); else if (e.key === 'Home') to(0); else if (e.key === 'End') to(-1); else if (e.key === 'Tab') closeMenus();
    else if (e.key.length === 1 && /\S/.test(e.key)) { const hit = all.find((x) => x.textContent.trim().toLowerCase().startsWith(e.key.toLowerCase())); hit?.focus(); }
  };
  document.addEventListener('pointerdown', away, true); document.addEventListener('keydown', keys, true); addEventListener('resize', closeOnce); 
  function closeOnce() { closeMenus(); }
  closeMenus = () => {
    closeMenus = () => {}; anchor.setAttribute('aria-expanded', 'false'); document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', keys, true); removeEventListener('resize', closeOnce);
    leave(box, [{}, { opacity: 0, scale: 0.96, translate: `0 ${up ? 4 : -4}px` }], 110);
  };
}
/** A dropdown. options: [value, label, sub?] */
export function pick({ options, value, onpick, box, tip, label }) {
  const text = h('span.cut'), b = h('button.pick', { class: box ? 'box' : '', tip, 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-label': label });
  const show = (move) => { const o = options.find((x) => x[0] === value); text.textContent = o ? o[1] : ''; if (move) animate(text, [{ opacity: 0, translate: '0 7px' }, { opacity: 1, translate: '0 0' }], { duration: 260, easing: EASE }); };
  b.append(text, icon('down')); show();
  b.onclick = () => menu(b, options.map((o) => ({ label: o[1], sub: o[2], on: o[0] === value, run: () => { if (o[0] === value) return; value = o[0]; show(true); onpick(value); } })));
  return b;
}

// ---- tabs, segments, switches ----
/** The mark stretches towards the new item and then catches up. */
function marker(box, bar, find) {
  let last = null;
  const place = () => { const b = find(); if (!b || !b.offsetWidth) return; const l = b.offsetLeft, r = box.clientWidth - l - b.offsetWidth; bar.classList.toggle('left', last != null && l < last); if (last == null) { bar.style.transition = 'none'; requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.transition = ''; })); } last = l; bar.style.left = `${l}px`; bar.style.right = `${r}px`; };
  requestAnimationFrame(place); document.fonts?.ready.then(place); new ResizeObserver(place).observe(box); return place;
}
export function tabBar(items, value, onpick) {
  const bar = h('span.bar'), box = h('div.tabs', { role: 'tablist' });
  const all = items.map(([k, label, badge]) => h('button', { role: 'tab', 'data-tab': k, onclick: () => choose(k) }, label, badge != null && h('span.badge2.num', null, badge)));
  box.append(bar, ...all); const place = marker(box, bar, () => box.querySelector('.on'));
  const paint = () => all.forEach((b) => { const on = b.dataset.tab === value; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; });
  const at = (k) => items.findIndex((x) => x[0] === k);
  function choose(k) { if (k === value) return; const dir = Math.sign(at(k) - at(value)); value = k; paint(); place(); onpick(k, dir); }
  box.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; const n = (at(value) + d + items.length) % items.length; choose(items[n][0]); all[n].focus(); };
  box.choose = choose; paint(); return box;
}
export function seg(options, value, onpick) {
  const thumb = h('span.thumb'), box = h('div.seg', { role: 'radiogroup' });
  const all = options.map(([k, l]) => h('button', { role: 'radio', onclick: (e) => { if (k === value) return; value = k; paint(); place(); onpick(k, e); } }, l));
  box.append(thumb, ...all); const place = marker(box, thumb, () => box.querySelector('.on'));
  const paint = () => all.forEach((b, i) => { const on = options[i][0] === value; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
  paint(); return box;
}
export const switcher = (value, label, onpick) => { const b = h('button.switch', { role: 'switch', 'aria-checked': value, 'aria-label': label, onclick: () => { value = !value; b.setAttribute('aria-checked', value); onpick(value, () => { value = !value; b.setAttribute('aria-checked', value); }); } }); return b; };

// ---- dialogs ----
export function dialog(fill) {
  const veil = h('div.veil'), box = h('div.dialog', { role: 'dialog', 'aria-modal': 'true' }), last = document.activeElement; let open = true;
  const close = () => { if (!open) return; open = false; document.removeEventListener('keydown', keys); last?.isConnected && last.focus?.({ preventScroll: true }); leave(box, [{}, { opacity: 0, scale: 0.96, translate: '0 8px' }], 130); veil.inert = true; leave(veil, [{}, { opacity: 0 }], 170); };
  const keys = (e) => {
    if (e.key === 'Escape') close();
    if (e.key === 'Tab') { const f = [...box.querySelectorAll('button,input,textarea,a[href]')].filter((x) => !x.disabled); const i = f.indexOf(document.activeElement); if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f.at(e.shiftKey ? -1 : 0)?.focus(); } }
  };
  veil.onpointerdown = (e) => { if (e.target === veil) close(); }; document.addEventListener('keydown', keys);
  box.append(...[fill(close)].flat(9).filter(Boolean)); veil.append(box); $('#layer').append(veil); box.querySelector('input,textarea,button')?.focus();
  animate(box, [{ opacity: 0, scale: 0.93, translate: '0 14px' }, { opacity: 1, scale: 1, translate: '0 0' }], { duration: 460, easing: SPRING });
}
export const confirmBox = (title, text, yes, run, bad) => dialog((close) => [h('h2', null, title), h('p', null, text), h('div.acts', null, h('button.btn', { onclick: close }, t('Cancel')), h('button.btn', { class: bad ? 'danger' : 'main', onclick: () => { close(); run(); } }, yes))]);

// ---- tooltips ----
let tipTimer, tipAt = 0;
function showTip(el) {
  const tip = $('#tip'); if (!el.isConnected) return; tip.textContent = el.dataset.tip; const r = el.getBoundingClientRect(), w = tip.offsetWidth, up = r.bottom + tip.offsetHeight + 10 > innerHeight;
  tip.style.setProperty('--dy', up ? '4px' : '-4px'); tip.style.left = `${Math.max(6, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 6))}px`; tip.style.top = `${up ? r.top - tip.offsetHeight - 7 : r.bottom + 7}px`; tip.classList.add('on');
}
const hideTip = () => { clearTimeout(tipTimer); const tip = $('#tip'); if (tip.classList.contains('on')) { tipAt = Date.now(); tip.classList.remove('on'); } };
document.addEventListener('pointerover', (e) => { const el = e.target.closest?.('[data-tip]'); hideTip(); if (el && e.pointerType !== 'touch') tipTimer = setTimeout(() => showTip(el), Date.now() - tipAt < 300 ? 40 : 420); });
document.addEventListener('pointerdown', hideTip); document.addEventListener('scroll', hideTip, true);

// Buttons answer the finger: a quick press, then they spring back.
document.addEventListener('pointerdown', (e) => {
  const b = e.target.closest?.('.btn,.chip,.nav,.card,.place,.pick,.vid button,.brains button'); if (!b || b.disabled || e.button) return; b.classList.add('down');
  const up = () => { removeEventListener('pointerup', up); removeEventListener('pointercancel', up); setTimeout(() => b.classList.remove('down'), calm() ? 0 : 60); }; addEventListener('pointerup', up); addEventListener('pointercancel', up);
});
