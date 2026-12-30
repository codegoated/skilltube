// The flow between steps. Every step has an id and a list of ways out: { to: id | 'end', when }.
import { randomBytes } from 'node:crypto';

const newId = () => `s${randomBytes(3).toString('hex')}`;

/** Turns the step numbers an AI writes into stable ids, and fills in the plain "then the next one". */
export function wire(w) {
  const steps = w.steps;
  if (steps.every((s) => s.id && Array.isArray(s.next) && s.next.every((n) => typeof n.to === 'string'))) return w;
  steps.forEach((s) => { s.id ||= newId(); });
  steps.forEach((s, i) => {
    const seen = new Set(), out = [];
    for (const n of s.next || []) {
      const to = typeof n.to === 'string' ? n.to : n.to === 0 || n.to > steps.length ? 'end' : steps[n.to - 1]?.id;
      if (!to || to === s.id || seen.has(to)) continue;
      seen.add(to); out.push({ to, when: String(n.when || '').trim() });
    }
    s.next = out.length ? out : [{ to: steps[i + 1]?.id || 'end', when: '' }];
  });
  // A step nobody leads to would be lost: hang it from the one before.
  for (let i = 1; i < steps.length; i++) {
    if (reachable(steps).has(steps[i].id)) continue;
    const prev = steps[i - 1];
    if (prev.next.length === 1 && !prev.next[0].when) prev.next = [{ to: steps[i].id, when: '' }]; else prev.next.push({ to: steps[i].id, when: '' });
  }
  return w;
}

export function reachable(steps) {
  const by = new Map(steps.map((s) => [s.id, s])), seen = new Set(), todo = steps.length ? [steps[0].id] : [];
  while (todo.length) { const id = todo.pop(); if (seen.has(id) || !by.has(id)) continue; seen.add(id); by.get(id).next.forEach((n) => todo.push(n.to)); }
  return seen;
}

/** Keeps the flow sensible when steps are added, removed or reordered in the list. */
export function rewire(before, after) {
  const old = new Map(before.map((s, i) => [s.id, { s, i }])), alive = new Set(after.map((s) => s.id));
  const plain = (s, i, list) => s.next.length === 1 && !s.next[0].when && s.next[0].to === (list[i + 1]?.id || 'end');
  const resolve = (to, guard = 0) => (to === 'end' || alive.has(to) || guard > 200 ? to : old.has(to) ? resolve(old.get(to).s.next[0]?.to || 'end', guard + 1) : 'end');
  after.forEach((s, i) => {
    const o = old.get(s.id);
    if (!o || plain(o.s, o.i, before)) { s.next = [{ to: after[i + 1]?.id || 'end', when: '' }]; return; }
    s.next = dedupe(s, s.next.map((n) => ({ ...n, to: resolve(n.to) })));
  });
  return after;
}
const dedupe = (s, next) => { const seen = new Set(); return next.filter((n) => n.to !== s.id && !seen.has(n.to) && seen.add(n.to)); };

/** For edits made on the map: links are taken as drawn, only impossible ones are dropped. */
export function clean(after) {
  const ids = new Set(after.map((s) => s.id));
  after.forEach((s) => { s.next = dedupe(s, (s.next || []).filter((n) => n.to === 'end' || ids.has(n.to)).map((n) => ({ to: n.to, when: String(n.when || '').slice(0, 200) }))); });
  return after;
}

/** The ways out of a step as numbers, or null when it simply continues with the next one. */
export function route(steps, i) {
  const s = steps[i], at = new Map(steps.map((x, n) => [x.id, n + 1]));
  if (!s.next || (s.next.length === 1 && !s.next[0].when && s.next[0].to === (steps[i + 1]?.id || 'end'))) return null;
  return s.next.map((n) => ({ step: at.get(n.to) || null, when: n.when }));
}
export { newId };
