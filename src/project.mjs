// Projects: many videos, one skill. Each video is studied once and kept; the combiner takes the best of all of them.
import { randomBytes } from 'node:crypto';
import { rewire, wire } from './graph.mjs';
import { PROVIDERS } from './llm.mjs';
import { lint, renderAll } from './render.mjs';
import { matcher, paragraphs } from './transcript.mjs';
import { AppError, clock, parseClock } from './util.mjs';
import * as W from './workflow.mjs';
import * as yt from './youtube.mjs';

export const MAX_VIDEOS = 25;
const MAX_STUDY = 3, FULL = 240000;
const PENDING = ['queued', 'reading', 'studying'];
const newKey = () => `v${randomBytes(3).toString('hex')}`;

export const isBusy = (f) => ['queued', 'running'].includes(f.status) || !!f.videos?.some((v) => PENDING.includes(v.status));
export const isDirty = (f) => { const ready = f.videos.filter((v) => v.status === 'ready').map((v) => v.key); return !!f.workflow && (ready.length !== (f.built || []).length || ready.some((k) => !f.built.includes(k)) || f.videos.some((v) => v.stale)); };

/** Numbers instead of ids, times as text: the shape the AI writes and reads. */
export function plain(wf, keys) {
  const num = new Map(wf.steps.map((s, i) => [s.id, i + 1]));
  return { ...wf, steps: wf.steps.map(({ t, verified, risky, id, next, v, also, ...x }) => ({ ...x, ...(keys ? { video: keys.indexOf(v) + 1, also: (also || []).map((k) => keys.indexOf(k) + 1).filter(Boolean) } : {}), at: clock(t), next: next.map((n) => ({ to: num.get(n.to) || 0, when: n.when })) })) };
}

/** What each kind of forge gives the AI to read, and how its quotes are traced back. */
export function material(store, f) {
  const room = PROVIDERS[store.settings.provider]?.room || 200000;
  if (!f.videos) {
    const cues = store.cues(f.id), find = matcher(cues), paras = paragraphs(cues);
    return {
      cues, text: () => W.lines(paras).join('\n').slice(0, room),
      trace: (quote, at) => { const said = Math.min(parseClock(at), f.source.duration || Infinity), hit = find(quote, said); return { t: Math.floor(hit ? hit.t : said), verified: !!hit }; },
      timed: () => f.source.timed,
    };
  }
  const list = f.videos.map((v, i) => ({ v, n: i + 1, cues: v.status === 'ready' ? store.cues(f.id, v.key) : [] })).filter((x) => x.cues.length);
  for (const x of list) { x.find = matcher(x.cues); x.paras = paragraphs(x.cues); }
  const size = list.reduce((n, x) => n + x.paras.reduce((m, p) => m + p.text.length + 9, 0), 0);
  return {
    cues: Object.fromEntries(list.map((x) => [x.v.key, x.cues])),
    text: (steps) => list.map((x) => {
      // Everything when it fits; otherwise the parts around the steps that came from each video.
      const near = size <= Math.min(FULL, room) || !steps ? x.paras : x.paras.filter((p) => steps.some((s) => s.v === x.v.key && Math.abs(s.t - p.t) < 90));
      return `<transcript video="${x.n}" title=${JSON.stringify(x.v.source.title)}>\n${W.lines(near).join('\n')}\n</transcript>`;
    }).join('\n\n').slice(0, room),
    trace: (quote, at, n) => {
      const own = list.find((x) => x.n === n), said = Math.min(parseClock(at), own?.v.source.duration || Infinity), hit = own?.find(quote, said);
      if (hit) return { v: own.v.key, t: Math.floor(hit.t), verified: true };
      // The AI sometimes credits the wrong video: look for the words in the others.
      for (const x of list) { if (x === own) continue; const h = x.find(quote); if (h && h.score >= 0.8) return { v: x.v.key, t: Math.floor(h.t), verified: true }; }
      return { v: own?.v.key || list[0]?.v.key, t: Math.floor(said) || 0, verified: false };
    },
    timed: (s) => f.videos.find((v) => v.key === s.v)?.source.timed !== false,
  };
}

/** Ties every step to the second (and the video) its quote was said, then runs the checks that need no AI. */
export function settle(f, w, m) {
  wire(w);
  for (const s of w.steps) {
    Object.assign(s, m.trace(s.quote, s.at, s.video));
    if (f.videos) { s.also = [...new Set((s.also || []).map((n) => f.videos[n - 1]?.key))].filter((k) => k && k !== s.v); delete s.video; }
    delete s.at;
  }
  if (f.videos) w.contributions = (w.contributions || []).map((c) => ({ v: f.videos[c.video - 1]?.key || c.v, summary: c.summary })).filter((c) => c.v);
  return lint(w, m.timed);
}

export const Projects = (Base) => class extends Base {
  constructor(...a) {
    super(...a); this.studying = new Map(); this.studies = [];
    for (const f of this.store.list()) for (const v of f.videos || []) if (v.status === 'queued') this.studies.push([f.id, v.key]);
    setImmediate(() => this.studyPump());
  }
  project(id) { const f = this.store.get(id); if (!f.videos) throw new AppError('not_project', 'That is a single skill, not a project.'); return f; }

  async createProject({ name, goal, language, urls = [], from = [] }) {
    const f = {
      id: randomBytes(5).toString('hex'), createdAt: Date.now(), status: 'collecting', stage: 'study', source: { kind: 'project', url: '', title: String(name || '').trim().slice(0, 120) || 'New project', channel: '', duration: 0, timed: true },
      options: { language: language || this.store.settings.language, focus: String(goal || '').slice(0, 500) }, videos: [], built: [], auto: true, stages: {}, files: {}, edited: [], chat: [], version: 1,
    };
    const items = await this.collect(f, { urls, from });
    this.store.save(f); this.enlist(f, items);
    return f;
  }
  async addVideos(id, { urls = [], from = [] }) {
    const f = this.project(id), items = await this.collect(f, { urls, from });
    if (!items.length) throw new AppError('repeated', 'Those videos are already in this project.');
    this.enlist(f, items); return f;
  }
  /** Links, playlists and skills from the library, without repeats. */
  async collect(f, { urls, from }) {
    const seen = new Set(f.videos.map((v) => v.source.url || v.from)), items = [];
    const add = (source, extra) => { const k = source.url || extra?.from; if (seen.has(k)) return; seen.add(k); items.push({ key: newKey(), status: 'queued', source, ...extra }); };
    for (const id of from) { const x = this.store.get(id); if (x.videos || x.status !== 'done') continue; add(structuredClone(x.source), { from: id }); }
    for (const url of urls.map((u) => String(u).trim()).filter(Boolean)) {
      const list = yt.playlistId(url);
      if (list) { for (const v of await this.yt.playlist(list)) add({ kind: 'youtube', id: v.id, url: v.url, title: v.title, channel: v.channel, thumb: v.thumb, duration: v.duration }); continue; }
      const p = yt.parseUrl(url); if (!p) throw new AppError('bad_url', 'That is not a YouTube or Instagram video link.');
      const known = this.previews.get(p.id)?.info;
      add({ ...p, title: known?.title || (p.kind === 'instagram' ? 'Instagram reel' : url), channel: known?.channel || '', duration: known?.duration || 0, thumb: p.kind === 'youtube' ? `https://i.ytimg.com/vi/${p.id}/hqdefault.jpg` : '' });
    }
    const left = MAX_VIDEOS - f.videos.length;
    if (items.length > left && left <= 0) throw new AppError('full', `A project holds up to ${MAX_VIDEOS} videos.`);
    return items.slice(0, left);
  }
  enlist(f, items) {
    f.videos.push(...items); f.auto = !f.workflow; this.face(f);
    this.store.save(f); this.touch(f);
    for (const v of items) this.studies.push([f.id, v.key]);
    this.studyPump();
  }
  face(f) { f.source.thumb = f.videos.find((v) => v.source.thumb)?.source.thumb || ''; f.source.duration = f.videos.reduce((n, v) => n + (v.source.duration || 0), 0); }
  removeVideo(id, key) {
    const f = this.project(id), i = f.videos.findIndex((v) => v.key === key); if (i < 0) throw new AppError('not_found', 'Not found', 404);
    if (['queued', 'running'].includes(f.status)) throw new AppError('busy', 'Wait until the skill is finished, or stop it first.');
    this.studies = this.studies.filter(([a, b]) => a !== id || b !== key); this.studying.get(`${id}/${key}`)?.abort();
    f.videos.splice(i, 1); this.store.dropCues(id, key); this.face(f); this.store.save(f); this.touch(f); this.maybeCombine(f);
    return f;
  }
  retryVideo(id, key) {
    const f = this.project(id), v = f.videos.find((x) => x.key === key); if (!v || PENDING.includes(v.status)) return f;
    Object.assign(v, { status: 'queued', error: null, reused: false, stale: (f.built || []).includes(key) }); this.store.save(f); this.touch(f); this.studies.push([id, key]); this.studyPump(); return f;
  }
  stopStudies(id) { this.studies = this.studies.filter(([a]) => a !== id); for (const [k, c] of this.studying) if (k.startsWith(`${id}/`)) c.abort(); }

  // ---- studying each video ----
  studyPump() {
    while (this.studying.size < MAX_STUDY && this.studies.length) {
      const [id, key] = this.studies.shift(), f = this.store.forges.get(id), v = f?.videos.find((x) => x.key === key); if (!v) continue;
      const ctl = new AbortController(); this.studying.set(`${id}/${key}`, ctl);
      this.study(f, v, ctl.signal).finally(() => {
        this.studying.delete(`${id}/${key}`); this.studyPump();
        if (this.store.forges.has(id) && f.videos.includes(v)) { this.face(f); this.store.save(f); this.touch(f); this.maybeCombine(f); }
      });
    }
  }
  async study(f, v, signal) {
    const show = (status, note) => { v.status = status; v.note = note || null; this.touch(f); };
    try {
      show('reading');
      const twin = v.from ? this.store.forges.get(v.from) : this.store.list().find((x) => !x.videos && x.status === 'done' && x.source.url && x.source.url === v.source.url);
      if (twin) { // Already studied as a skill of its own: use that work, it costs nothing.
        v.source = structuredClone(twin.source); this.store.saveCues(f.id, this.store.cues(twin.id), v.key); v.drafts = [plain(twin.workflow)]; v.reused = true; v.error = null; v.status = 'ready'; return;
      }
      const cues = await this.read({ options: f.options.speech ? { speech: f.options.speech } : {}, source: v.source, temp: true }, signal, (n) => show('reading', n));
      this.store.saveCues(f.id, cues, v.key);
      const paras = paragraphs(cues); v.words = cues.reduce((n, c) => n + c.text.split(/\s+/).length, 0);
      if (v.words < 40) throw new AppError('too_short', 'There is almost no speech in this video, so there is nothing to turn into steps.');
      show('studying');
      const s = structuredClone(this.store.settings), parts = W.split(paras, PROVIDERS[s.provider]?.room || 200000), drafts = [];
      for (let i = 0; i < parts.length; i++) drafts.push(await this.llm(s, { ...W.studyRequest({ source: v.source }, parts[i], { lang: f.options.language, focus: f.options.focus || f.source.title, part: i + 1, parts: parts.length }), signal }));
      v.drafts = drafts.filter((d) => d.usable && (d.steps.length || d.concepts.length || d.pitfalls.length || d.takeaways.length));
      if (!v.drafts.length) throw new AppError('not_useful', drafts[0].unusable_reason || 'This video adds nothing useful to the project.');
      v.error = null; v.status = 'ready';
    } catch (e) {
      const known = e instanceof AppError; if (!known && !signal.aborted) console.error(e);
      v.status = 'failed'; v.error = signal.aborted ? { code: 'cancelled', message: 'Cancelled' } : { code: known ? e.code : 'unexpected', message: known ? e.message : `Something went wrong: ${e.message}` };
    } finally { v.note = null; }
  }

  // ---- combining ----
  maybeCombine(f) { if (f.auto && !isBusy(f) && f.videos.some((v) => v.status === 'ready')) this.combine(f.id); }
  combine(id) {
    const f = this.project(id);
    if (['queued', 'running'].includes(f.status)) return f;
    if (f.videos.some((v) => PENDING.includes(v.status))) { f.auto = true; this.store.save(f); this.touch(f); return f; }
    if (!f.videos.some((v) => v.status === 'ready')) throw new AppError('no_videos', 'Add at least one video that can be read.');
    Object.assign(f, { status: 'queued', stage: 'merge', stages: {}, error: null }); this.store.save(f); this.queue.push(id); this.touch(f); this.pump();
    return f;
  }
  async build(f, signal, { stage, watcher, settings, model }) {
    f.auto = false;
    const ready = f.videos.map((v, i) => ({ v, n: i + 1 })).filter((x) => x.v.status === 'ready'), m = material(this.store, f);
    const lang = f.options.language === 'video' ? (ready.find((x) => x.v.source.lang)?.v.source.lang || 'en').split('-')[0] : f.options.language;
    f.lang = lang; const opts = { lang: ['en', 'es'].includes(lang) ? lang : 'video', focus: f.options.focus };
    stage('merge'); f.stages.merge.videos = ready.length;
    let wf;
    const only = ready.length === 1 && ready[0].v.drafts.length === 1 && ready[0].v.drafts[0].steps.length ? ready[0] : null;
    if (only) wf = { ...structuredClone(only.v.drafts[0]), contributions: [], conflicts: [], steps: structuredClone(only.v.drafts[0].steps).map((s) => ({ ...s, video: only.n, also: [] })) };
    else wf = await model(W.combineRequest(f, ready, opts), watcher());
    if (!wf.usable || !wf.steps.length) throw new AppError('not_a_process', wf.unusable_reason || 'These videos do not teach a process together, so there are no steps to map.');
    let notes = settle(f, wf, m); f.wip = wf; f.stages.merge.steps = wf.steps.length;
    let review = null;
    if (settings.review) {
      stage('review');
      review = await model(W.reviewRequest(f, m.text(wf.steps), plain(wf, f.videos.map((v) => v.key)), notes, opts));
      if (review.verdict === 'revise' || total(review) < 75) {
        f.stages.review.sentBack = true; f.stages.review.first = total(review); this.touch(f);
        const better = await model(W.reviseRequest(f, m.text(wf.steps), plain(wf, f.videos.map((v) => v.key)), review, notes, opts), watcher());
        if (better.usable && better.steps.length) {
          const again = settle(f, better, m), second = await model(W.reviewRequest(f, m.text(better.steps), plain(better, f.videos.map((v) => v.key)), again, opts));
          if (total(second) >= total(review)) { wf = f.wip = better; review = second; notes = again; }
        }
      }
      review = tidy(review);
    }
    stage('write');
    const first = !f.workflow;
    for (const { v } of ready) delete v.stale;
    Object.assign(f, { workflow: wf, review, layout: null, edited: [], built: ready.map((x) => x.v.key), updatedAt: Date.now(), version: first ? 1 : (f.version || 1) + 1 });
    f.files = renderAll(f, m.cues); f.stages.write.end = Date.now();
  }
};
export const total = (r) => Math.round((r.clarity + r.specificity + r.safety + r.testability) / 4);
export const tidy = (r) => { for (const k of ['clarity', 'specificity', 'safety', 'testability']) r[k] = Math.max(0, Math.min(100, Math.round(r[k]))); return { ...r, overall: total(r) }; };
export { rewire };
