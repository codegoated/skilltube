// Cues in, readable paragraphs out. Also matches quotes back to the second they were said.
import { AppError, parseClock } from './util.mjs';

const NOISE = /^[\[(](music|applause|laughter|música|aplausos|risas|silence)[\])]$/i;

export function paragraphs(cues, { min = 20, max = 55 } = {}) {
  const out = [];
  let cur = null, prevEnd = 0;
  for (const c of cues) {
    const text = c.text.replace(/^(>>|-)\s*/, '').trim();
    if (!text || NOISE.test(text)) continue;
    const len = cur ? c.t - cur.t : 0;
    if (cur && (len > max || (len > min && /[.!?…]["')]?$/.test(cur.text)) || (len > 8 && c.t - prevEnd > 3))) { out.push(cur); cur = null; }
    if (cur) cur.text += ` ${text}`; else cur = { t: c.t, text };
    prevEnd = c.t + (c.d || 0);
  }
  if (cur) out.push(cur);
  return out;
}

/** Accepts .srt, .vtt, "[mm:ss] text" lines or plain text. */
export function parseText(raw) {
  const text = String(raw || '').replace(/\r/g, '').replace(/^\uFEFF/, '').trim();
  if (text.length < 40) throw new AppError('too_short', 'That transcript is too short to work with.');
  if (/-->/.test(text)) {
    const cues = [];
    for (const block of text.split(/\n\s*\n/)) {
      const lines = block.split('\n'), i = lines.findIndex((l) => l.includes('-->'));
      if (i < 0) continue;
      const [a, b] = lines[i].split('-->').map((x) => parseClock(x.trim().split(/\s/)[0].split(/[.,]/)[0]));
      const body = lines.slice(i + 1).join(' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
      if (body && body !== cues.at(-1)?.text) cues.push({ t: a, d: Math.max(0, b - a), text: body });
    }
    if (cues.length) return { cues, timed: true };
  }
  const stamped = [];
  let open = null;
  for (const line of text.split('\n')) {
    const m = line.match(/^\s*[\[(]?((?:\d{1,2}:)?\d{1,2}:\d{2})[\])]?\s*[-–—:]?\s*(.*)$/);
    if (m) { open = { t: parseClock(m[1]), d: 0, text: m[2].trim() }; stamped.push(open); }
    else if (open && line.trim()) open.text = `${open.text} ${line.trim()}`.trim();
  }
  const cues = stamped.filter((c) => c.text);
  if (cues.length >= 3) return { cues, timed: true };
  // No times: number the sentences so citations still have an order.
  const parts = text.replace(/\s+/g, ' ').match(/[^.!?]+[.!?]*\s*/g) || [text];
  return { cues: parts.map((p, i) => ({ t: i * 4, d: 4, text: p.trim() })).filter((c) => c.text), timed: false };
}

const words = (s) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];

export function matcher(cues) {
  const list = [], where = new Map();
  cues.forEach((c, ci) => words(c.text).forEach((w, k, all) => {
    // Spread the words over the cue so long cues still give a close second.
    if (!where.has(w)) where.set(w, []);
    where.get(w).push(list.length);
    list.push({ w, t: c.t + (c.d || 0) * (k / all.length), ci });
  }));
  /** Finds where a quote was said. Returns { t, score } or null when it is not in the video. */
  return (quote, hint) => {
    const q = words(quote).slice(0, 24);
    if (q.length < 3) return null;
    const starts = new Set();
    q.slice(0, 5).forEach((w, i) => (where.get(w) || []).forEach((p) => starts.add(Math.max(0, p - i))));
    let best = null;
    for (const s of starts) {
      const bag = new Map();
      for (let i = s; i < Math.min(list.length, s + q.length + 2); i++) bag.set(list[i].w, (bag.get(list[i].w) || 0) + 1);
      let hit = 0;
      for (const w of q) { const n = bag.get(w); if (n) { hit++; bag.set(w, n - 1); } }
      const score = hit / q.length, far = hint == null ? 0 : Math.abs(list[s].t - hint);
      if (score >= 0.7 && (!best || score > best.score + 0.05 || (score > best.score - 0.05 && far < best.far))) best = { t: list[s].t, score, far };
    }
    return best && { t: best.t, score: best.score };
  };
}
