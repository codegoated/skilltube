// The orchestrator: runs each forge through transcriber, mapper, reviewer and writer.
import { randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { ask, PROVIDERS } from './llm.mjs';
import { fetchAudio, transcribe } from './media.mjs';
import { FILES, renderAll } from './render.mjs';
import { paragraphs, parseText } from './transcript.mjs';
import { AppError, slugify } from './util.mjs';
import { clean, newId as stepId, rewire } from './graph.mjs';
import { isDirty, material, plain, Projects, settle, tidy, total } from './project.mjs';
import * as W from './workflow.mjs';
import * as yt from './youtube.mjs';

const MAX_RUNNING = 2, HOUR = 3600;
const newId = () => randomBytes(5).toString('hex');

class Engine extends EventEmitter {
  constructor(store, { helper, llm = ask, youtube = yt } = {}) {
    super(); this.setMaxListeners(0);
    this.store = store; this.helper = helper; this.llm = llm; this.yt = youtube;
    this.toolsDir = path.join(store.dir, 'tools');
    this.queue = []; this.running = new Map(); this.previews = new Map();
  }

  // ---- reading videos -------------------------------------------------
  async preview(url, signal) {
    const p = yt.parseUrl(url);
    if (!p) throw new AppError('bad_url', 'That is not a YouTube or Instagram video link.');
    if (p.kind === 'instagram') return { ...p, title: 'Instagram reel', channel: '', duration: 0, tracks: [], track: null };
    const hit = this.previews.get(p.id);
    if (hit && Date.now() - hit.at < 10 * 60e3) return hit.info;
    const info = await this.yt.videoInfo(p.id, { signal });
    if (this.previews.size > 50) this.previews.clear();
    this.previews.set(p.id, { at: Date.now(), info });
    return info;
  }

  async read(f, signal, note) {
    const o = f.options, src = f.source;
    if (o.text) {
      const { cues, timed } = parseText(o.text);
      Object.assign(src, { timed, captions: 'pasted', duration: cues.at(-1).t + cues.at(-1).d });
      return cues;
    }
    const speech = async (file) => {
      const r = await transcribe(file, { helper: this.helper, language: o.speech || 'auto', signal, onNote: note, onProgress: (p) => this.progress(f, { fraction: p }) });
      Object.assign(src, { timed: true, captions: 'speech', lang: r.lang, duration: src.duration || r.cues.at(-1).t + r.cues.at(-1).d });
      return r.cues;
    };
    if (o.file) return speech(o.file);
    if (src.kind === 'youtube') {
      const info = await this.yt.videoInfo(src.id, { wanted: o.track, signal });
      Object.assign(src, { title: info.title, channel: info.channel, duration: info.duration, description: info.description, thumb: info.thumb, chapters: info.chapters, timed: true });
      this.touch(f);
      if (info.live) throw new AppError('live', 'This video is live right now. Try again when the stream has ended.');
      if (info.track) {
        Object.assign(src, { captions: info.track.kind, lang: info.track.lang });
        return this.yt.captions(info.track, signal);
      }
      if (info.duration > 4 * HOUR) throw new AppError('no_captions', 'This video has no captions and is too long to transcribe here (4 hours at most).');
    }
    const a = await fetchAudio(src.url, { toolsDir: this.toolsDir, signal, onNote: note });
    try {
      if (src.kind === 'instagram') {
        const text = a.info.description || '';
        Object.assign(src, { title: text.split('\n')[0].slice(0, 90) || a.info.title || 'Instagram reel', channel: a.info.channel || a.info.uploader || '', duration: a.info.duration || 0, description: text, chapters: [] });
        this.touch(f);
      }
      return await speech(a.file);
    } finally { await rm(a.dir, { recursive: true, force: true }); }
  }

  async transcript(url, track) {
    const done = this.store.list().find((f) => f.source.url === yt.parseUrl(url)?.url && f.status === 'done' && (!track || f.options.track === track));
    if (done) return { source: done.source, cues: this.store.cues(done.id) };
    const f = { options: { track }, source: { ...(yt.parseUrl(url) || (() => { throw new AppError('bad_url', 'That is not a YouTube or Instagram video link.'); })()), title: '' }, temp: true };
    const cues = await this.read(f, AbortSignal.timeout(20 * 60e3));
    return { source: f.source, cues };
  }

  // ---- queue ----------------------------------------------------------
  create({ url, text, file, title, track, speech, focus, language }) {
    let source;
    if (text) source = { kind: 'text', url: '', title: title || 'Pasted transcript' };
    else if (file) source = { kind: 'file', url: '', title: title || path.basename(file).replace(/\.\w+$/, '') };
    else {
      source = yt.parseUrl(url);
      if (!source) throw new AppError('bad_url', 'That is not a YouTube or Instagram video link.');
      const known = this.previews.get(source.id)?.info;
      source.title = known?.title || url; source.thumb = known?.thumb || ''; source.channel = known?.channel || ''; source.duration = known?.duration || 0;
    }
    if (text) parseText(text);
    const f = {
      id: newId(), createdAt: Date.now(), status: 'queued', stage: 'read', source,
      options: { track, speech, focus: (focus || '').slice(0, 500), language: language || this.store.settings.language, text, file },
      stages: {}, files: {}, edited: [], chat: [], version: 1,
    };
    this.store.save(f); this.queue.push(f.id); this.touch(f); this.pump();
    return f;
  }
  retry(id) {
    const f = this.store.get(id);
    if (f.videos) return this.combine(id);
    if (this.running.has(id) || f.status === 'queued') return f;
    Object.assign(f, { status: 'queued', stage: 'read', stages: {}, error: null });
    this.store.save(f); this.queue.push(id); this.touch(f); this.pump();
    return f;
  }
  cancel(id) {
    const f = this.store.get(id);
    this.queue = this.queue.filter((x) => x !== id);
    this.running.get(id)?.abort();
    if (f.videos) { this.stopStudies(id); f.auto = false; if (f.status === 'queued') f.status = f.workflow ? 'done' : 'collecting'; this.store.save(f); this.touch(f); return f; }
    if (f.status === 'queued') { f.status = 'failed'; f.error = { code: 'cancelled', message: 'Cancelled' }; this.store.save(f); this.touch(f); }
    return f;
  }
  remove(id) { this.cancel(id); this.store.remove(id); this.emit('event', { type: 'removed', id }); }
  pump() {
    while (this.running.size < MAX_RUNNING && this.queue.length) {
      const id = this.queue.shift(), ctl = new AbortController();
      this.running.set(id, ctl);
      this.work(this.store.get(id), ctl.signal).finally(() => { this.running.delete(id); this.pump(); });
    }
  }
  touch(f) { if (!f.temp) this.emit('event', { type: 'forge', forge: this.brief(f) }); }
  progress(f, p) { if (!f.temp) this.emit('event', { type: 'progress', id: f.id, stage: f.stage, ...p }); }
  brief(f) {
    const { description, ...source } = f.source, wf = f.wip || f.workflow;
    const project = f.videos && { auto: f.auto, dirty: isDirty(f), focus: f.options.focus, built: f.built, videos: f.videos.map((v) => { const { description: _, chapters, ...src } = v.source; return { key: v.key, status: v.status, note: v.note, error: v.error, reused: v.reused, source: src, found: v.drafts ? v.drafts.reduce((n, d) => n + d.steps.length, 0) : null, gave: f.workflow?.contributions?.find((c) => c.v === v.key)?.summary }; }) };
    return { ...(project ? { project } : {}), id: f.id, status: f.status, stage: f.stage, stages: f.stages, createdAt: f.createdAt, error: f.error, source, lang: f.lang, title: f.workflow?.title, name: f.workflow && slugify(f.workflow.name), steps: wf?.steps.map((s) => ({ v: s.v, id: s.id, next: s.next, checkpoint: s.checkpoint, class: s.class, stop: s.checkpoint !== 'none', t: s.t, title: s.title })), score: f.review?.overall ?? null, seconds: f.seconds };
  }

  async work(f, signal) {
    const began = Date.now();
    const stage = (name) => {
      const now = Date.now(), prev = f.stages[f.stage];
      if (prev && !prev.end) prev.end = now;
      f.stage = name; f.stages[name] = { start: now }; this.touch(f);
    };
    const note = (key) => { f.stages[f.stage].note = key; this.touch(f); };
    // Reads the steps out of the answer while the AI is still writing it, so the wait shows real progress.
    const watcher = () => {
      let text = '', n = 0, last = 0;
      return (d) => {
        text += d; if (Date.now() - last < 250) return; last = Date.now();
        const titles = [...text.matchAll(/"title"\s*:\s*"((?:[^"\\]|\\.)*)"\s*,\s*"class"\s*:\s*"(ai|auto|human)"/g)].map((m) => { try { return { title: JSON.parse(`"${m[1]}"`), class: m[2] }; } catch { return null; } }).filter(Boolean);
        if (titles.length !== n) { n = titles.length; this.progress(f, { titles }); }
      };
    };
    const settings = structuredClone(this.store.settings);
    const model = (req, onText) => this.llm(settings, { ...req, signal, onText });
    try {
      if (f.videos) {
        Object.assign(f, { status: 'running', error: null, provider: settings.provider });
        await this.build(f, signal, { stage, watcher, settings, model });
        delete f.wip; f.status = 'done'; f.seconds = Math.round((Date.now() - began) / 1000); this.store.save(f); this.touch(f); return;
      }
      Object.assign(f, { status: 'running', error: null, provider: settings.provider, version: f.version || 1, edited: [], layout: null });
      stage('read');
      const cues = await this.read(f, signal, note);
      this.store.saveCues(f.id, cues);
      const paras = paragraphs(cues), words = cues.reduce((n, c) => n + c.text.split(/\s+/).length, 0);
      if (words < 40) throw new AppError('too_short', 'There is almost no speech in this video, so there is nothing to turn into steps.');
      f.stages.read.words = words;
      f.lang = f.options.language === 'video' || !f.options.language ? (f.source.lang || guessLang(cues)) : f.options.language;
      const opts = { lang: f.options.language === 'video' ? 'video' : f.options.language, focus: f.options.focus };

      stage('map');
      const parts = W.split(paras, PROVIDERS[settings.provider]?.room || 200000);
      let wf;
      if (parts.length === 1) wf = await model(W.mapRequest(f, parts[0], { ...opts, part: 1, parts: 1 }), watcher());
      else {
        const drafts = [];
        for (let i = 0; i < parts.length; i++) { f.stages.map.part = [i + 1, parts.length]; this.touch(f); drafts.push(await model(W.mapRequest(f, parts[i], { ...opts, part: i + 1, parts: parts.length }), watcher())); }
        const good = drafts.filter((d) => d.usable && d.steps.length);
        wf = good.length > 1 ? await model(W.mergeRequest(f, good, opts), watcher()) : good[0] || drafts[0];
      }
      if (!wf.usable || !wf.steps.length) throw new AppError('not_a_process', wf.unusable_reason || 'This video does not teach a process, so there are no steps to map.');

      const m = material(this.store, f);
      let notes = settle(f, wf, m);
      f.workflow = wf;
      f.stages.map.steps = wf.steps.length;

      f.review = null;
      if (settings.review) {
        // The reviewer reads everything when it fits; for very long videos it reads the parts around each step.
        const text = parts.length === 1 ? parts[0] : W.lines(paras.filter((p) => wf.steps.some((s) => Math.abs(s.t - p.t) < 90))).join('\n').slice(0, PROVIDERS[settings.provider].room);
        stage('review');
        let review = await model(W.reviewRequest(f, text, plain(wf), notes, opts));
        if (review.verdict === 'revise' || total(review) < 75) {
          f.stages.review.sentBack = true; f.stages.review.first = total(review); this.touch(f);
          const better = await model(W.reviseRequest(f, text, plain(wf), review, notes, opts), watcher());
          if (better.usable && better.steps.length) {
            const again = settle(f, better, m), second = await model(W.reviewRequest(f, text, plain(better), again, opts));
            if (total(second) >= total(review)) { f.workflow = better; review = second; notes = again; }
          }
        }
        f.review = tidy(review);
      }

      stage('write');
      f.updatedAt = Date.now();
      f.files = renderAll(f, cues);
      delete f.options.text;
      f.stages.write.end = Date.now();
      f.status = 'done'; f.seconds = Math.round((Date.now() - began) / 1000);
    } catch (e) {
      const known = e instanceof AppError;
      if (!known && !signal.aborted) console.error(e);
      // A project keeps its last good skill when an update fails.
      f.status = f.videos ? (f.workflow ? 'done' : 'failed') : 'failed'; delete f.wip;
      f.error = signal.aborted ? { code: 'cancelled', message: 'Cancelled' } : { code: known ? e.code : 'unexpected', message: known ? e.message : `Something went wrong: ${e.message}` };
    }
    if (this.store.forges.has(f.id)) { this.store.save(f); this.touch(f); }
  }

  // ---- after the forge ------------------------------------------------
  editWorkflow(id, patch) {
    const f = this.store.get(id);
    if (!f.workflow) throw new AppError('not_ready', 'This forge has no steps yet.');
    const w = structuredClone(f.workflow), text = (v, n = 4000) => String(v ?? '').slice(0, n);
    for (const k of ['title', 'name', 'description', 'goal']) if (typeof patch[k] === 'string' && patch[k].trim()) w[k] = text(patch[k]);
    w.name = slugify(w.name);
    // Moving things around the map changes no file.
    if (patch.layout !== undefined && !patch.steps) {
      f.layout = Object.fromEntries(Object.entries(patch.layout || {}).slice(0, 200).filter(([, p]) => Array.isArray(p) && p.every(Number.isFinite)).map(([k, p]) => [k, [Math.round(p[0]), Math.round(p[1])]]));
      this.store.save(f); return f;
    }
    if (patch.layout) f.layout = { ...f.layout, ...patch.layout };
    if (Array.isArray(patch.steps)) {
      if (!patch.steps.length) throw new AppError('empty', 'A skill needs at least one step.');
      w.steps = patch.steps.slice(0, 100).map((s) => ({
        title: text(s.title, 200) || 'Step', class: W.CLASSES.includes(s.class) ? s.class : 'ai', checkpoint: W.CHECKPOINTS.includes(s.checkpoint) ? s.checkpoint : 'none',
        why: text(s.why), instructions: (s.instructions || []).map((x) => text(x)).filter((x) => x.trim()), code: (s.code || []).map((c) => ({ language: text(c.language, 30), content: text(c.content, 40000) })),
        expected: text(s.expected), decision: text(s.decision), quote: text(s.quote), t: Math.max(0, Number(s.t) || 0), verified: !!s.verified, risky: !!s.risky, ...(f.videos ? { v: f.videos.some((v) => v.key === s.v) ? s.v : undefined, also: (s.also || []).filter((k) => f.videos.some((v) => v.key === k)) } : {}),
        id: /^s[a-z0-9]{3,12}$/.test(s.id) ? s.id : stepId(), next: Array.isArray(s.next) ? s.next.map((n) => ({ to: String(n.to), when: text(n.when, 200) })) : [],
      }));
      if (patch.map) clean(w.steps); else rewire(f.workflow.steps, w.steps);
    }
    f.workflow = w; f.version = (f.version || 1) + 1; f.updatedAt = Date.now(); f.edited = [];
    f.files = renderAll(f, material(this.store, f).cues);
    this.store.save(f); this.touch(f);
    return f;
  }
  /** Applies the reviewer's open suggestions, then scores the result again. */
  async improve(id) {
    const f = this.store.get(id), s = structuredClone(this.store.settings);
    if (f.status !== 'done' || !f.review?.issues.length) throw new AppError('not_ready', 'There is nothing to improve here.');
    const m = material(this.store, f), version = f.version, wf = f.workflow, keys = f.videos?.map((v) => v.key);
    const opts = { lang: f.options.language === 'video' && f.videos ? f.lang : f.options.language || 'video', focus: f.options.focus };
    const better = await this.llm(s, W.reviseRequest(f, m.text(wf.steps), plain(wf, keys), f.review, [], opts));
    if (!better.usable || !better.steps.length) throw new AppError('ai', 'The AI could not improve this skill. Try again.');
    const notes = settle(f, better, m), review = tidy(await this.llm(s, W.reviewRequest(f, m.text(better.steps), plain(better, keys), notes, opts)));
    if (f.version !== version || !this.store.forges.has(id)) throw new AppError('changed', 'The skill changed meanwhile, so the suggestions were not applied.');
    if (review.overall < f.review.overall - 3) throw new AppError('worse', 'The suggestions made the skill worse, so nothing was changed.');
    Object.assign(f, { workflow: better, layout: null, review, version: version + 1, updatedAt: Date.now(), edited: [] });
    f.files = renderAll(f, m.cues); this.store.save(f); this.touch(f);
    return f;
  }
  editFile(id, name, content) {
    const f = this.store.get(id);
    if (!FILES.includes(name) || !(name in f.files)) throw new AppError('not_found', 'That file does not exist.', 404);
    if (name === 'agent.json') { try { JSON.parse(content); } catch { throw new AppError('json', 'agent.json must stay valid JSON.'); } }
    f.files[name] = String(content); f.edited = [...new Set([...f.edited, name])]; f.updatedAt = Date.now();
    this.store.save(f); this.touch(f);
    return f;
  }
  async question(id, question, signal) {
    const f = this.store.get(id), q = String(question || '').trim().slice(0, 1000);
    if (!q) throw new AppError('empty', 'Write a question first.');
    const m = material(this.store, f), s = this.store.settings;
    if (!Object.values(m.cues).length) throw new AppError('not_ready', 'The transcript is not ready yet.');
    const a = await this.llm(s, { ...W.answerRequest(f, m.text(), q, f.chat || []), signal });
    const entry = { q, a: a.answer, found: a.found, at: Date.now(), citations: a.citations.map((c) => ({ quote: c.quote, ...m.trace(c.quote, c.at, c.video) })) };
    f.chat = [...(f.chat || []), entry]; this.store.save(f);
    return entry;
  }
}

export class Forge extends Projects(Engine) {}

export function guessLang(cues) {
  const t = ` ${cues.slice(0, 200).map((c) => c.text).join(' ').toLowerCase()} `;
  const count = (l) => l.reduce((n, w) => n + t.split(` ${w} `).length - 1, 0);
  return count(['que', 'de', 'el', 'la', 'los', 'para', 'una', 'con']) > count(['the', 'and', 'to', 'of', 'you', 'is', 'that', 'this']) ? 'es' : 'en';
}

/** Skill folder as it should sit on disk. */
export function skillFolder(f, all = true) {
  const name = slugify(f.workflow.name), out = { [`${name}/SKILL.md`]: f.files['SKILL.md'], [`${name}/references/transcript.md`]: f.files['transcript.md'] };
  if (all) for (const n of ['SOP.md', 'prompt.txt', 'agent.json']) out[`${name}/${n}`] = f.files[n];
  return { name, files: out };
}
