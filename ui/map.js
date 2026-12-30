// The map: a node canvas of the skill. Drag, connect, branch, insert, and walk through the flow.
import { animate, calm, glide } from '/motion.js';

const W = 216, H = 90, GY = 46, GAP = 64;
const START = 'start', END = 'end';

const rounded = (pts, r = 14) => {
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1], [x, y] = pts[i], [nx, ny] = pts[i + 1];
    const a = Math.min(r, Math.hypot(x - px, y - py) / 2), b = Math.min(r, Math.hypot(nx - x, ny - y) / 2);
    const u = (fx, fy, k) => { const l = Math.hypot(fx - x, fy - y) || 1; return [x + ((fx - x) / l) * k, y + ((fy - y) / l) * k]; };
    const [ax, ay] = u(px, py, a), [bx, by] = u(nx, ny, b);
    d += `L${ax} ${ay}Q${x} ${y} ${bx} ${by}`;
  }
  return `${d}L${pts.at(-1)[0]} ${pts.at(-1)[1]}`;
};

export class FlowMap {
  constructor({ h, icon, t, clock, classes, stops, when }, { steps, source, tools = [], layout = null, readonly = false, onselect, onchange, onlayout }) {
    Object.assign(this, { h, icon, t, clock, classes, stops, when, source, tools, readonly, onselect, onchange, onlayout });
    this.view = { x: 40, y: 40, k: 1 }; this.nodes = new Map(); this.wires = new Map(); this.first = true; this.sel = null; this.walk = null; this.past = []; this.moved = false;
    this.layout = layout;
    this.world = h('div.world'); this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); this.svg.setAttribute('class', 'wires');
    this.tags = h('div'); this.world.append(this.svg, this.tags);
    this.el = h('div.map', { tabIndex: 0, 'aria-label': t('Map of the skill') }, this.world);
    if (!readonly) this.el.append(this.controls());
    this.pointer(); this.set(steps);
    this.ro = new ResizeObserver(() => { if (!this.el.clientWidth) return; if (!this.moved) { const w = this.el.clientWidth; if (w === this.wide) return; this.wide = w; this.place(); this.sync(); this.fit(undefined, true); } });
    this.ro.observe(this.el);
  }

  set(steps) {
    const old = new Map(this.pos); this.steps = steps; this.place(); const to = this.pos; this.pos = new Map([...to].map(([id, p]) => [id, old.has(id) ? [...old.get(id)] : [...p]]));
    this.draw(); if (!this.moved) { this.pos2 = to; this.fit(); this.pos2 = null; } this.glideTo(to); this.first = false;
  }
  /** Moves the nodes to their new places, cables included. */
  glideTo(to, ms = 460) {
    cancelAnimationFrame(this.raf); const from = new Map([...to.keys()].map((id) => [id, [...(this.pos.get(id) || to.get(id))]]));
    if (calm() || ![...to].some(([id, p]) => Math.hypot(p[0] - from.get(id)[0], p[1] - from.get(id)[1]) > 1)) { this.pos = to; this.sync(); return; }
    const t0 = performance.now(), run = (now) => { const p = Math.min(1, Math.max(0, now - t0) / ms), e = 1 - (1 - p) ** 4; for (const [id, b] of to) { const a = from.get(id); this.pos.set(id, [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e]); } this.sync(); if (p < 1) this.raf = requestAnimationFrame(run); };
    this.raf = requestAnimationFrame(run);
  }
  ids() { return [START, ...this.steps.map((s) => s.id), END]; }
  size(id) { return id === START ? [150, H] : id === END ? [112, H] : [W, H]; }
  links() {
    const out = this.steps.length ? [{ from: START, to: this.steps[0].id, when: '', k: 0, n: 1, fixed: true }] : [];
    for (const s of this.steps) s.next.forEach((x, k) => out.push({ from: s.id, to: x.to, when: x.when, k, n: s.next.length }));
    return out;
  }

  // ---- layout ----
  place(tidy) {
    const ids = this.ids(), order = new Map(ids.map((x, i) => [x, i])), links = this.links(), rank = new Map([[START, 0]]);
    for (const id of ids.slice(1)) rank.set(id, 0);
    // Steps are in working order, so a link to an earlier step is a loop and does not push the layout.
    for (const id of ids) for (const l of links) if (l.from === id && order.get(l.to) > order.get(id)) rank.set(l.to, Math.max(rank.get(l.to), rank.get(id) + 1));
    ids.slice(1, -1).forEach((id, i) => { if (!rank.get(id)) rank.set(id, i + 1); });
    rank.set(END, Math.max(0, ...ids.slice(0, -1).map((x) => rank.get(x))) + 1);
    const cols = new Map(); ids.forEach((id) => { const r = rank.get(id); cols.set(r, [...(cols.get(r) || []), id]); });
    const GX = links.some((l) => l.when) ? 118 : 76; // room for the conditions
    const grid = (per) => {
      const rows = []; for (const [r, list] of cols) { const y = Math.floor(r / per); rows[y] = Math.max(rows[y] || 1, list.length); }
      const top = []; let y = 0; for (let i = 0; i < rows.length; i++) { top[i] = y; y += (rows[i] || 1) * (H + GY) - GY + GAP; }
      return { per, top, height: y - GAP };
    };
    // Whatever number of columns lets the whole flow be read at the largest size.
    const bw = (this.el?.clientWidth || 990) - 72, bh = (this.el?.clientHeight || 640) - 110;
    let best = null; for (let per = 3; per <= Math.min(8, Math.max(3, cols.size)); per++) { const g = grid(per); g.k = Math.min(1, bw / (per * (W + GX) - GX + 40), bh / g.height); if (!best || g.k > best.k + 0.01) best = g; }
    const { per, top } = best; this.gutter = new Map(ids.map((id) => [id, top[Math.floor(rank.get(id) / per)] - GAP / 2]));
    this.pos = new Map(); this.rank = rank;
    for (const [r, list] of cols) list.forEach((id, lane) => {
      const saved = !tidy && this.layout?.[id];
      this.pos.set(id, saved ? [...saved] : [(r % per) * (W + GX) + (id === START ? W - 150 : 0), top[Math.floor(r / per)] + lane * (H + GY)]);
    });
  }
  fit(ids, still) {
    const box = this.el.getBoundingClientRect(); if (!box.width) return;
    const pos = this.pos2 || this.pos, all = [...(ids || pos.keys())].map((id) => [...pos.get(id), ...this.size(id)]);
    const x0 = Math.min(...all.map((a) => a[0])), y0 = Math.min(...all.map((a) => a[1])) - 18, x1 = Math.max(...all.map((a) => a[0] + a[2])), y1 = Math.max(...all.map((a) => a[1] + a[3])) + 18;
    const pad = 36, k = Math.max(0.35, Math.min(1, (box.width - pad * 2) / (x1 - x0), (box.height - pad - (this.readonly ? pad : 62)) / (y1 - y0)));
    this.move((box.width - (x1 - x0) * k) / 2 - x0 * k, Math.max(this.readonly ? pad : 62, (box.height - (y1 - y0) * k) / 2) - y0 * k, k, !this.first && !still);
  }
  move(x, y, k = this.view.k, smooth) {
    this.view = { x, y, k }; this.world.classList.toggle('smooth', !!smooth);
    this.world.style.transform = `translate(${x}px,${y}px) scale(${k})`;
    this.el.style.backgroundPosition = `${x}px ${y}px`; this.el.style.backgroundSize = `${22 * k}px ${22 * k}px`;
  }
  /** Keeps gliding a little after a drag is released. */
  coast(vx, vy) { cancelAnimationFrame(this.slip); if (calm()) return; const run = () => { vx *= 0.93; vy *= 0.93; if (Math.hypot(vx, vy) < 0.3) return; this.move(this.view.x + vx, this.view.y + vy); this.slip = requestAnimationFrame(run); }; this.slip = requestAnimationFrame(run); }
  zoom(by, cx, cy) {
    const b = this.el.getBoundingClientRect(), px = cx ?? b.width / 2, py = cy ?? b.height / 2, k = Math.max(0.3, Math.min(1.8, this.view.k * by)), f = k / this.view.k;
    this.moved = true; this.move(px - (px - this.view.x) * f, py - (py - this.view.y) * f, k, cx == null);
  }
  center(id) {
    const [x, y] = this.pos.get(id), [w] = this.size(id), b = this.el.getBoundingClientRect(), k = Math.max(0.85, this.view.k);
    this.moved = true; this.move(b.width / 2 - (x + w / 2) * k, b.height * 0.4 - (y + H / 2) * k, k, true);
  }

  // ---- drawing ----
  draw() {
    const { h, icon, t } = this, keep = new Set(this.ids());
    for (const [id, el] of this.nodes) if (!keep.has(id)) { this.nodes.delete(id); el.classList.add('gone'); setTimeout(() => el.remove(), calm() ? 0 : 200); }
    this.ids().forEach((id) => {
      const i = this.steps.findIndex((s) => s.id === id), s = this.steps[i], key = s ? JSON.stringify([i, s.title, s.class, s.checkpoint, s.t, s.v, s.next.length]) : id + this.steps.length;
      let el = this.nodes.get(id);
      if (!el || el.dataset.key !== key) {
        const fresh = id === START
          ? h('div.node.start', null, this.source?.thumb ? h('img', { src: this.source.thumb.replace('hqdefault', 'mqdefault'), alt: '', draggable: false }) : h('span.tile', null, icon('play')), h('span', null, t('Video')))
          : id === END ? h('div.node.end', null, h('span.tile', null, icon('check')), h('span', null, t('Done')))
            : h('div.node', { class: s.class, role: 'button', tabIndex: 0, 'aria-label': `${i + 1}. ${s.title}`, onkeydown: (e) => { if (e.key === 'Enter') this.select(id); } }, h('span.tile', null, icon(s.class)), h('div.txt', null, h('b', null, s.title), h('small.num', null, [`${i + 1}`, this.tool(s) || t(this.classes[s.class][0]), this.source?.timed === false ? null : s.t != null && (this.when ? this.when(s) : this.clock(s.t))].filter(Boolean).join('  '))), s.checkpoint && s.checkpoint !== 'none' && h('span.badge', { tip: t('Stops for: {x}', { x: t(this.stops[s.checkpoint]).toLowerCase() }) }, icon('hand')));
        if (id !== START) fresh.append(h('i.port.in'));
        if (s) s.next.forEach((_, k) => fresh.append(this.port(id, k, s.next.length)));
        if (s && !s.next.length) fresh.append(this.port(id, 0, 1));
        if (id === START) fresh.append(h('i.port.out', { style: 'top:50%' }));
        fresh.dataset.key = key; fresh.dataset.id = id; fresh.style.setProperty('--at', `${this.first ? Math.min(14, this.rank.get(id)) * 55 : 0}ms`); if (el) { fresh.classList.add('still'); el.replaceWith(fresh); } else this.world.append(fresh);
        fresh.onpointerenter = () => this.light(id); fresh.onpointerleave = () => this.light(null);
        this.nodes.set(id, fresh); el = fresh;
      }
      el.classList.toggle('on', this.sel === id);
      if (id === END) el.classList.toggle('loose', !this.links().some((l) => l.to === END)); // a flow that only loops
    });
    this.sync();
  }
  tool(s) { const text = `${s.title} ${(s.instructions || []).join(' ')}`.toLowerCase(); return this.tools.map((x) => x.name.split(/[ (,]/)[0]).find((n) => n.length > 2 && text.includes(n.toLowerCase())); }
  port(id, k, n) { return this.h('i.port.out', { style: `top:${((k + 1) / (n + 1)) * 100}%`, 'data-k': k, tip: this.readonly ? null : this.t('Drag to connect') }); }
  /** Shows what a step is connected to while the pointer is on it. */
  light(id) { for (const w of this.wires.values()) w.g.classList.toggle('lit', !!id && (w.from === id || w.to === id)); }
  sync() {
    for (const [id, el] of this.nodes) { const [x, y] = this.pos.get(id); el.style.transform = `translate(${x}px,${y}px)`; }
    const NS = 'http://www.w3.org/2000/svg', seen = new Set();
    for (const l of this.links()) {
      if (!this.pos.has(l.to)) continue;
      const { d, mid, tight } = this.path(l), id = `${l.from}>${l.to}`, key = JSON.stringify([l.when, l.k, l.n, tight]); seen.add(id); let w = this.wires.get(id);
      if (!w) {
        const g = document.createElementNS(NS, 'g'), hit = document.createElementNS(NS, 'path'), line = document.createElementNS(NS, 'path'); hit.setAttribute('class', 'hit'); line.setAttribute('class', 'line'); line.setAttribute('pathLength', '1'); g.append(hit, line); g.dataset.link = id;
        w = { g, hit, line, from: l.from, to: l.to }; this.wires.set(id, w); this.svg.append(g); w.born = true;
        if (!calm()) { g.classList.add('draw'); g.style.setProperty('--at', `${this.first ? Math.min(14, this.rank.get(l.from)) * 55 + 120 : 60}ms`); line.addEventListener('animationend', () => g.classList.remove('draw'), { once: true }); }
      }
      if (w.d !== d) { w.d = d; w.hit.setAttribute('d', d); w.line.setAttribute('d', d); }
      if (w.key !== key && !w.naming) { w.key = key; const tag = this.tag(l, mid, w.g); tag?.classList.toggle('tight', !!tight); if (tag && w.born && this.first) { tag.classList.add('pop'); tag.style.setProperty('--at', `${Math.min(14, this.rank.get(l.from)) * 55 + 260}ms`); } if (w.tag) { if (tag) w.tag.replaceWith(tag); else w.tag.remove(); } else if (tag) this.tags.append(tag); w.tag = tag; }
      if (w.tag) { w.tag.style.left = `${mid[0]}px`; w.tag.style.top = `${mid[1]}px`; }
      w.born = false; w.g.classList.toggle('hot', !!this.walk?.wires.has(id));
    }
    for (const [id, w] of this.wires) if (!seen.has(id)) { this.wires.delete(id); w.tag?.remove(); w.g.classList.add('gone'); setTimeout(() => w.g.remove(), calm() ? 0 : 180); }
  }
  path(l) {
    const [ax, ay] = this.pos.get(l.from), [bx, by] = this.pos.get(l.to), [aw] = this.size(l.from);
    const x1 = ax + aw, y1 = ay + (H * (l.k + 1)) / (l.n + 1), x2 = bx, y2 = by + H / 2, dx = x2 - x1;
    if (dx > 20) {
      // Something may sit between the two when a branch skips ahead on the same line.
      const blocked = [...this.pos].some(([id, [x, y]]) => id !== l.from && id !== l.to && x > x1 - 10 && x < x2 - 10 && Math.min(y1, y2) < y + H && Math.max(y1, y2) > y);
      if (blocked) { const y = Math.min(ay, by) - 20 - l.k * 6; return { d: rounded([[x1, y1], [x1 + 22, y1], [x1 + 22, y], [x2 - 22, y], [x2 - 22, y2], [x2, y2]]), mid: [(x1 + x2) / 2, y] }; }
      const c = Math.max(30, dx / 2); return { d: `M${x1} ${y1}C${x1 + c} ${y1} ${x2 - c} ${y2} ${x2} ${y2}`, mid: [(x1 + x2) / 2, (y1 + y2) / 2], tight: dx < 130 };
    }
    const g = this.layout ? by - GAP / 2 : this.gutter.get(l.to), down = by > ay + H, y = down ? (g > ay + H ? g : by - GAP / 2) + (l.k - (l.n - 1) / 2) * 10 : Math.max(ay, by) + H + 18 + l.k * 8;
    return { d: rounded([[x1, y1], [x1 + 24 + l.k * 8, y1], [x1 + 24 + l.k * 8, y], [x2 - 26, y], [x2 - 26, y2], [x2, y2]]), mid: [x1 + (x2 - x1) * ((l.k + 1) / (l.n + 1)), y] };
  }
  tag(l, [x, y], g) {
    const { h, icon, t } = this;
    if (this.readonly) return l.when ? h('span.when', { style: `left:${x}px;top:${y}px` }, l.when) : null;
    const el = h('div.when', { class: l.when ? '' : 'quiet', style: `left:${x}px;top:${y}px` }, l.when && h('button', { onclick: () => this.rename(l, el), tip: t('Change the condition') }, l.when),
      h('span.tools', null, h('button', { tip: t('Insert a step here'), onclick: () => this.insert(l) }, icon('plus')), !l.fixed && !l.when && h('button', { tip: t('Add a condition'), onclick: () => this.rename(l, el) }, icon('edit')), !l.fixed && h('button', { tip: t('Remove this connection'), onclick: () => this.unlink(l) }, icon('x'))));
    const over = (on) => () => { el.classList.toggle('over', on); g.classList.toggle('over', on); };
    for (const n of [g, el]) { n.addEventListener('pointerenter', over(true)); n.addEventListener('pointerleave', over(false)); }
    return el;
  }

  // ---- changing the flow ----
  change(fn, layout) {
    const before = structuredClone(this.steps), steps = structuredClone(this.steps); fn(steps);
    this.past.push(before); if (this.past.length > 40) this.past.shift();
    this.onchange(steps, layout);
  }
  undo() { const last = this.past.pop(); if (last) this.onchange(last); }
  unlink(l) { this.change((ss) => { const s = ss.find((x) => x.id === l.from); s.next = s.next.filter((n) => n.to !== l.to); }); }
  link(from, to) { if (from === to || to === START) return; const s = this.steps.find((x) => x.id === from); if (!s || s.next.some((n) => n.to === to)) return; this.change((ss) => { ss.find((x) => x.id === from).next.push({ to, when: '' }); }); }
  rename(l, el) {
    const input = this.h('input', { value: l.when, placeholder: this.t('When...'), 'aria-label': this.t('Condition') }); let done = false;
    const w = this.wires.get(`${l.from}>${l.to}`); if (w) w.naming = true;
    const save = (ok) => { if (done) return; done = true; if (w) { w.naming = false; w.key = null; } const v = input.value.trim(); if (ok && v !== l.when) this.change((ss) => { ss.find((x) => x.id === l.from).next.find((n) => n.to === l.to).when = v; }); else this.sync(); };
    input.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') save(true); if (e.key === 'Escape') save(false); }; input.onblur = () => save(true);
    el.className = 'when naming'; el.replaceChildren(input); input.focus(); input.select();
  }
  blank(id) { return { id, title: this.t('New step'), class: 'human', checkpoint: 'none', why: '', instructions: [], code: [], expected: '', decision: '', quote: '', t: 0, verified: true, risky: false, next: [] }; }
  insert(l, at) {
    const id = `s${Math.random().toString(36).slice(2, 8).padEnd(6, '0')}`;
    this.want = id;
    this.change((ss) => {
      const from = ss.findIndex((x) => x.id === l.from), s = this.blank(id); s.t = ss[Math.max(0, from)]?.t || 0;
      if (l.to) { s.next = [{ to: l.to, when: '' }]; if (from >= 0) ss[from].next.find((n) => n.to === l.to).to = id; } else if (from >= 0) { ss[from].next.push({ to: id, when: '' }); s.next = [{ to: END, when: '' }]; }
      ss.splice(from + 1, 0, s);
    }, at && { [id]: at });
  }
  select(id) { this.sel = id; for (const [k, el] of this.nodes) el.classList.toggle('on', k === id); this.onselect?.(this.steps.findIndex((s) => s.id === id)); }

  // ---- mouse and keys ----
  pointer() {
    const el = this.el, at = (e) => { const b = el.getBoundingClientRect(); return [(e.clientX - b.left - this.view.x) / this.view.k, (e.clientY - b.top - this.view.y) / this.view.k]; };
    el.addEventListener('wheel', (e) => {
      if (this.readonly && !e.ctrlKey) return; e.preventDefault(); const b = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) this.zoom(Math.exp(-e.deltaY * 0.01), e.clientX - b.left, e.clientY - b.top); else { cancelAnimationFrame(this.slip); this.moved = true; this.move(this.view.x - e.deltaX, this.view.y - e.deltaY); }
    }, { passive: false });
    el.addEventListener('keydown', (e) => {
      if (e.target.matches('input,textarea') || this.readonly) return;
      if ((e.metaKey || e.ctrlKey) && e.key === 'z') { e.preventDefault(); this.undo(); }
      if (e.key === 'Escape') this.select(null);
      if (e.key === '0') this.home();
    });
    el.addEventListener('pointerdown', (e) => {
      if (e.button || e.target.closest('.when,.dock,.walk')) return;
      const node = e.target.closest('.node'), id = node?.dataset.id, port = e.target.closest('.port.out'), sx = e.clientX, sy = e.clientY; let drag = false;
      const wiring = port && id !== START && !this.readonly, view = { ...this.view }, from = id && [...this.pos.get(id)];
      let ghost, aim = null, last = [sx, sy, performance.now()], vx = 0, vy = 0; cancelAnimationFrame(this.slip);
      if (wiring) { ghost = document.createElementNS('http://www.w3.org/2000/svg', 'path'); ghost.setAttribute('class', 'ghostline'); this.svg.append(ghost); }
      const mv = (m) => {
        const dx = m.clientX - sx, dy = m.clientY - sy; if (!drag && Math.hypot(dx, dy) < 4) return; drag = true;
        if (wiring) { const over = document.elementFromPoint(m.clientX, m.clientY)?.closest?.('.node'), near = over && over.dataset.id !== id && over.dataset.id !== START ? over.dataset.id : null; if (near !== aim) { aim = near; for (const n of this.nodes.values()) n.classList.toggle('aim', n.dataset.id === aim); } const [x, y] = aim ? [this.pos.get(aim)[0], this.pos.get(aim)[1] + H / 2] : at(m), x1 = from[0] + W, y1 = from[1] + H / 2, c = Math.max(30, Math.abs(x - x1) / 2); ghost.setAttribute('d', `M${x1} ${y1}C${x1 + c} ${y1} ${x - c} ${y} ${x} ${y}`); ghost.classList.toggle('held', !!aim); }
        else if (id && !this.readonly) { node.classList.add('drag'); this.pos.set(id, [from[0] + dx / this.view.k, from[1] + dy / this.view.k]); this.sync(); }
        else { this.moved = true; el.classList.add('pan'); const now = performance.now(), dt = Math.max(1, now - last[2]); vx = 0.6 * vx + 0.4 * ((m.clientX - last[0]) / dt) * 16; vy = 0.6 * vy + 0.4 * ((m.clientY - last[1]) / dt) * 16; last = [m.clientX, m.clientY, now]; this.move(view.x + dx, view.y + dy); }
      };
      const up = (u) => {
        removeEventListener('pointercancel', up); if (drag && !id && !wiring && performance.now() - last[2] < 60) this.coast(vx, vy);
        removeEventListener('pointermove', mv); removeEventListener('pointerup', up); el.classList.remove('pan'); node?.classList.remove('drag'); ghost?.remove(); for (const n of this.nodes.values()) n.classList.remove('aim');
        if (wiring && drag) { const over = document.elementFromPoint(u.clientX, u.clientY)?.closest?.('.node')?.dataset.id, [x, y] = at(u); if (over) this.link(id, over); else if (document.elementFromPoint(u.clientX, u.clientY)?.closest?.('.map') === el) this.insert({ from: id }, [Math.round(x), Math.round(y - H / 2)]); }
        else if (id && drag && !this.readonly) { this.moved = true; this.layout = Object.fromEntries(this.pos); this.onlayout?.(this.layout); }
        else if (!drag) { if (id === START) this.seek?.(0); else if (id && id !== START && id !== END) this.select(id); else if (!id && this.sel) this.select(null); }
      };
      addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    });
  }
  home() { this.moved = false; this.fit(); }
  controls() {
    const { h, icon, t } = this, b = (i, tip, on) => h('button.btn.sq', { tip, onclick: on }, icon(i));
    this.dock = h('div.dock', null, h('button.btn.main', { onclick: () => this.start() }, icon('play'), t('Walk through')), h('span.set2', null, b('plus', t('Zoom in'), () => this.zoom(1.2)), b('minus', t('Zoom out'), () => this.zoom(1 / 1.2)), b('fit', t('See everything (0)'), () => this.home()), b('tidy', t('Tidy up'), () => { this.layout = null; this.moved = false; const old = this.pos; this.place(true); const to = this.pos; this.pos = old; this.pos2 = to; this.fit(); this.pos2 = null; this.glideTo(to); this.onlayout?.({}); }), b('undo', t('Undo'), () => this.undo())));
    glide(this.dock.lastChild, '.btn'); return this.dock;
  }

  // ---- walking through ----
  start() { if (!this.steps.length) return; this.walk = { trail: [], wires: new Set(), id: null, auto: true }; this.select(null); this.dock.hidden = true; this.el.classList.add('walking'); this.panel = this.h('div.walk', { role: 'group', 'aria-label': this.t('Walk through') }); this.el.append(this.panel); this.step(this.steps[0].id, START); }
  stop() { clearTimeout(this.timer); this.walk = null; this.el.classList.remove('walking'); const pn = this.panel; if (pn) { pn.inert = true; animate(pn, [{}, { opacity: 0, translate: '0 14px' }], { duration: 150, easing: 'ease-in', fill: 'forwards' }).finished.then(() => pn.remove()); } this.dock.hidden = false; for (const el of this.nodes.values()) el.classList.remove('now', 'past'); this.sync(); this.home(); }
  /** A dot runs along the cable to the next step. */
  travel(from, to) {
    const line = this.wires.get(`${from}>${to}`)?.line; if (calm() || !line) return Promise.resolve();
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle'), n = line.getTotalLength(), ms = Math.min(900, Math.max(380, n * 1.1)), t0 = performance.now(); dot.setAttribute('r', 6); dot.setAttribute('class', 'pulse'); this.svg.append(dot);
    return new Promise((done) => { const run = (now) => { const p = Math.min(1, Math.max(0, now - t0) / ms), e = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2, at = line.getPointAtLength(n * e); dot.setAttribute('cx', at.x); dot.setAttribute('cy', at.y); if (p < 1 && dot.isConnected && line.isConnected) requestAnimationFrame(run); else { dot.remove(); done(); } }; requestAnimationFrame(run); });
  }
  async step(id, from) {
    clearTimeout(this.timer); const w = this.walk; if (from) { w.trail.push([from, id]); w.wires.add(`${from}>${id}`); } w.id = id;
    this.center(id); if (from) { this.sync(); this.panel.classList.add('hold'); await this.travel(from, id); if (this.walk !== w || w.id !== id) return; this.panel.classList.remove('hold'); }
    const been = new Set(w.trail.map(([a]) => a)); for (const [k, el] of this.nodes) { el.classList.toggle('now', k === id); el.classList.toggle('past', been.has(k) && k !== id); }
    this.sync(); this.paintWalk(); if (from) animate(this.nodes.get(id), [{ scale: 1 }, { scale: 1.045 }, { scale: 1 }], { duration: 420, easing: 'ease-out' });
    const s = this.steps.find((x) => x.id === id), stop = !s || s.class === 'human' || s.checkpoint !== 'none' || s.next.length !== 1;
    if (w.auto && !stop) this.timer = setTimeout(() => this.walk && this.step(s.next[0].to, id), 2400);
  }
  back() { const w = this.walk; if (w.trail.length < 2) return; w.auto = false; const [a, b] = w.trail.pop(); if (!w.trail.some(([x, y]) => x === a && y === b)) w.wires.delete(`${a}>${b}`); this.step(a); }
  paintWalk() { const old = this.panel.offsetHeight; this.fillWalk(); if (old > 30) animate(this.panel, [{ height: `${old}px`, overflow: 'clip' }, { height: `${this.panel.offsetHeight}px`, overflow: 'clip' }], { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)' }); [...this.panel.children].forEach((c, n) => animate(c, [{ opacity: 0, translate: '0 7px' }, { opacity: 1, translate: '0 0' }], { duration: 280, delay: n * 30, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' })); }
  fillWalk() {
    const { h, icon, t } = this, w = this.walk, i = this.steps.findIndex((s) => s.id === w.id), s = this.steps[i];
    const x = h('button.btn.bare.sq', { tip: t('Close'), onclick: () => this.stop() }, icon('x'));
    if (!s) { this.panel.replaceChildren(h('div.row', null, h('h3.grow', null, t('The work is done')), x), h('p.mute', null, t('{n} steps on this path', { n: w.trail.length - 1 })), h('div.row', null, h('button.btn.main', { onclick: () => { this.stop(); this.start(); } }, icon('redo'), t('Start over')))); return; }
    const held = s.checkpoint !== 'none', person = s.class === 'human', go = (to) => this.step(to, s.id);
    const next = s.next.length ? s.next : [{ to: END, when: '' }];
    this.panel.replaceChildren(...[
      h('div.row', null, h('span.tag', { class: s.class }, t(this.classes[s.class][0])), h('span.grow'), this.source?.timed !== false && this.seek && h('button.time', { tip: t('Play from {x}', { x: this.clock(s.t) }), onclick: () => this.seek(s.t, s.v) }, icon('play'), this.clock(s.t)), x),
      h('h3', null, `${i + 1}. ${s.title}`), s.instructions.length > 0 && h('ul', null, s.instructions.slice(0, 4).map((l) => h('li', null, l))),
      s.expected && h('p.mute', null, `${t('Expected')}: ${s.expected}`),
      held && h('p.stopline', null, icon('hand'), t('Here the agent stops and asks you: {x}', { x: t(this.stops[s.checkpoint]).toLowerCase() })),
      h('div.row.wrap', null, w.trail.length > 1 && h('button.btn', { onclick: () => this.back() }, t('Back')),
        next.map((n, k) => h('button.btn', { class: k === 0 && next.length === 1 ? 'main' : '', onclick: () => { w.auto = true; go(n.to); } }, next.length > 1 ? n.when || t('Otherwise') : held ? t('Approve and continue') : person ? t('I did it, continue') : t('Next'))))].filter(Boolean));
  }
  destroy() { clearTimeout(this.timer); cancelAnimationFrame(this.raf); cancelAnimationFrame(this.slip); this.walk = null; this.ro.disconnect(); }
}
