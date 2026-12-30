// Local web server: the interface, the REST API and the MCP endpoint. Listens on this computer only.
import { timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FILES, transcriptMd } from './render.mjs';
import { skillFolder } from './forge.mjs';
import { connect, connection, install, TARGETS } from './install.mjs';
import { findBin, listModels, PROVIDERS } from './llm.mjs';
import { mcp } from './mcp.mjs';
import { isBusy } from './project.mjs';
import { AppError } from './util.mjs';
import { zip } from './zip.mjs';

const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const UI = path.join(path.dirname(fileURLToPath(import.meta.url)), '../ui');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png' };
const CSP = "default-src 'self'; img-src 'self' https://i.ytimg.com data:; frame-src https://www.youtube-nocookie.com https://www.youtube.com; style-src 'self' 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const same = (a, b) => { const x = Buffer.from(String(a || '')), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

const arr = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 50) : []);
async function body(req, max = 8e6) {
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > max) throw new AppError('too_big', 'That is too large.', 413); chunks.push(c); }
  if (!n) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new AppError('json', 'The request is not valid JSON.'); }
}

export async function serve(forge, { port = 47820, hooks = {}, stdio = null, updater = null } = {}) {
  const store = forge.store, token = store.settings.token, handle = mcp(forge), ctx = { token, stdio, port };
  const publicSettings = () => {
    const { token: _t, providers, ...rest } = store.settings;
    return {
      ...rest, providers: Object.fromEntries(Object.entries(PROVIDERS).map(([k, p]) => [k, {
        label: p.label, type: p.type, models: p.models || [], model: providers[k]?.model ?? p.model, base: providers[k]?.base || p.base || '', hasKey: !!providers[k]?.key,
        ready: p.type === 'cli' ? !!findBin(k) : p.type === 'key' ? !!providers[k]?.key : !!providers[k]?.model,
      }])), targets: Object.fromEntries(Object.entries(TARGETS).map(([k, t]) => [k, t.label])), dataDir: store.dir, speech: !!forge.helper, platform: process.platform, arch: process.arch, version: VERSION,
    };
  };
  const full = (f) => ({ ...forge.brief(f), workflow: f.workflow, review: f.review, files: f.files, edited: f.edited, chat: f.chat, cites: f.videos ? Object.fromEntries(f.videos.map((v) => [v.key, { ...v.source, description: undefined }])) : undefined, layout: f.layout || null, options: { ...f.options, text: undefined }, description: f.source.description, provider: f.provider, version: f.version });

  const routes = [
    ['GET', /^\/api\/settings$/, () => publicSettings()],
    ['PATCH', /^\/api\/settings$/, async (_, req) => {
      const b = await body(req), patch = {};
      for (const [k, allowed] of Object.entries({ language: ['video', 'en', 'es'], ui: ['en', 'es'], theme: ['dark', 'light', 'system'], provider: Object.keys(PROVIDERS), review: [true, false], updates: [true, false] })) if (allowed.includes(b[k])) patch[k] = b[k];
      if (PROVIDERS[b.configure?.provider]) {
        const { provider, key, model, base } = b.configure, cur = { ...store.settings.providers[provider] };
        if (typeof key === 'string') cur.key = key.trim(); if (typeof model === 'string') cur.model = model.trim();
        if (typeof base === 'string' && provider === 'local') { if (base && !/^https?:\/\//.test(base)) throw new AppError('url', 'The address must start with http:// or https://'); cur.base = base.trim(); }
        patch.providers = { ...store.settings.providers, [provider]: cur };
      }
      store.saveSettings(patch); hooks.onSettings?.(store.settings);
      return publicSettings();
    }],
    ['GET', /^\/api\/models\/(\w+)$/, async ([k]) => { if (!PROVIDERS[k]) throw new AppError('not_found', 'Not found', 404); return { models: await listModels(k, store.settings.providers[k]) }; }],
    ['GET', /^\/api\/preview$/, async (_, req, url) => { const { description, tracks, ...p } = await forge.preview(url.searchParams.get('url')); return { ...p, track: p.track && { id: p.track.id, kind: p.track.kind }, tracks: tracks.map(({ id, lang, kind, label, dub }) => ({ id, lang, kind, label, dub: !!dub })).sort((a, b) => a.dub - b.dub || (b.id === p.track?.id) - (a.id === p.track?.id)) }; }],
    ['GET', /^\/api\/search$/, async (_, req, url) => ({ videos: await forge.yt.search(url.searchParams.get('q') || '', { limit: 16 }) })],
    ['GET', /^\/api\/transcript$/, async (_, req, url) => { const t = await forge.transcript(url.searchParams.get('url')); return { title: t.source.title, cues: t.cues, markdown: transcriptMd({ source: t.source, lang: t.source.lang }, t.cues) }; }],
    ['GET', /^\/api\/forges$/, () => ({ forges: store.list().map((f) => forge.brief(f)) })],
    ['POST', /^\/api\/forges$/, async (_, req) => {
      const b = await body(req);
      const urls = Array.isArray(b.urls) ? b.urls.slice(0, 25) : null;
      if (b.file && !hooks.allowedFile?.(b.file)) throw new AppError('file', 'Choose the file from SkillTube first.');
      return { forges: (urls ? urls.map((u) => forge.create({ ...b, url: u, track: undefined })) : [forge.create(b)]).map((f) => forge.brief(f)) };
    }],
    ['GET', /^\/api\/forges\/(\w+)$/, ([id]) => full(store.get(id))],
    ['PATCH', /^\/api\/forges\/(\w+)$/, async ([id], req) => full(forge.editWorkflow(id, await body(req)))],
    ['DELETE', /^\/api\/forges\/(\w+)$/, ([id]) => { forge.remove(id); return { ok: true }; }],
    ['POST', /^\/api\/projects$/, async (_, req) => { const b = await body(req); return forge.brief(await forge.createProject({ name: b.name, goal: b.goal, language: b.language, urls: arr(b.urls), from: arr(b.from) })); }],
    ['POST', /^\/api\/projects\/(\w+)\/videos$/, async ([id], req) => { const b = await body(req); return forge.brief(await forge.addVideos(id, { urls: arr(b.urls), from: arr(b.from) })); }],
    ['DELETE', /^\/api\/projects\/(\w+)\/videos\/(\w+)$/, ([id, key]) => forge.brief(forge.removeVideo(id, key))],
    ['POST', /^\/api\/projects\/(\w+)\/videos\/(\w+)\/retry$/, ([id, key]) => forge.brief(forge.retryVideo(id, key))],
    ['POST', /^\/api\/projects\/(\w+)\/combine$/, ([id]) => forge.brief(forge.combine(id))],
    ['PATCH', /^\/api\/projects\/(\w+)$/, async ([id], req) => { const b = await body(req), f = forge.project(id); if (typeof b.name === 'string' && b.name.trim()) f.source.title = b.name.trim().slice(0, 120); if (typeof b.goal === 'string') f.options.focus = b.goal.slice(0, 500); store.save(f); forge.touch(f); return forge.brief(f); }],
    ['GET', /^\/api\/update$/, () => updater?.state || { status: 'none' }],
    ['POST', /^\/api\/update\/(check|download|restart)$/, ([what]) => { if (!updater) throw new AppError('manual', 'This copy cannot update itself. Download the new version from GitHub.'); if (what === 'restart' && store.list().some(isBusy)) throw new AppError('busy', 'A skill is still being made. Restart when it is finished.'); return updater[what](); }],
    ['POST', /^\/api\/forges\/(\w+)\/retry$/, ([id]) => forge.brief(forge.retry(id))],
    ['POST', /^\/api\/forges\/(\w+)\/cancel$/, ([id]) => forge.brief(forge.cancel(id))],
    ['POST', /^\/api\/forges\/(\w+)\/improve$/, async ([id]) => full(await forge.improve(id))],
    ['POST', /^\/api\/forges\/(\w+)\/ask$/, async ([id], req) => forge.question(id, (await body(req)).question)],
    ['POST', /^\/api\/forges\/(\w+)\/install$/, async ([id], req) => install(store.get(id), await body(req))],
    ['GET', /^\/api\/forges\/(\w+)\/transcript$/, ([id], req, url) => { const f = store.get(id), key = url.searchParams.get('v'); if (f.videos && !f.videos.some((v) => v.key === key)) throw new AppError('not_found', 'Not found', 404); return { cues: store.cues(id, f.videos ? key : undefined) }; }],
    ['PUT', /^\/api\/forges\/(\w+)\/files\/([\w.]+)$/, async ([id, name], req) => full(forge.editFile(id, name, (await body(req)).content))],
    ['GET', /^\/api\/forges\/(\w+)\/files\/([\w.]+)$/, ([id, name], req, url, res) => {
      const f = store.get(id); if (!FILES.includes(name) || !f.files[name]) throw new AppError('not_found', 'Not found', 404);
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'content-disposition': `attachment; filename="${name}"` }); res.end(f.files[name]);
    }],
    ['GET', /^\/api\/forges\/(\w+)\/zip$/, ([id], req, url, res) => {
      const f = store.get(id); if (f.status !== 'done') throw new AppError('not_ready', 'This forge is not finished yet.');
      const { name, files } = skillFolder(f);
      res.writeHead(200, { 'content-type': 'application/zip', 'content-disposition': `attachment; filename="${name}.zip"` }); res.end(zip(files));
    }],
    ['GET', /^\/api\/connection$/, () => connection(ctx)],
    ['POST', /^\/api\/connection\/(\w+)$/, ([target]) => connect(ctx, target)],
    ['POST', /^\/api\/pick\/(folder|media)$/, async ([kind]) => ({ path: await hooks.pick?.(kind) || null })],
    ['POST', /^\/api\/reveal$/, async (_, req) => { hooks.reveal?.((await body(req)).path); return { ok: true }; }],
  ];

  const server = http.createServer(async (req, res) => {
    const send = (status, value, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers }); res.end(JSON.stringify(value)); };
    try {
      // Refuse other hostnames so a web page cannot reach this server by rebinding its DNS.
      if (![`127.0.0.1:${ctx.port}`, `localhost:${ctx.port}`].includes(req.headers.host)) return send(403, { error: 'Forbidden' });
      const url = new URL(req.url, `http://${req.headers.host}`), p = url.pathname;
      if (p === '/health') return send(200, { ok: true, name: 'skilltube' });
      if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) return send(403, { error: 'Forbidden' });
      const cookie = (req.headers.cookie || '').match(/(?:^|; )sw=([a-f0-9]+)/)?.[1];
      const authed = same(cookie, token) || same((req.headers.authorization || '').replace(/^Bearer /, ''), token);
      if (p === '/' && url.searchParams.has('t')) {
        if (!same(url.searchParams.get('t'), token)) return send(403, { error: 'Forbidden' });
        res.writeHead(302, { location: '/', 'set-cookie': `sw=${token}; HttpOnly; SameSite=Strict; Path=/` }); return res.end();
      }
      if (p === '/mcp') {
        if (!authed) return send(401, { error: 'Missing or wrong token' });
        if (req.method !== 'POST') { res.writeHead(405, { allow: 'POST' }); return res.end(); }
        const msg = await body(req);
        if (Array.isArray(msg)) { const out = (await Promise.all(msg.map(handle))).filter(Boolean); if (out.length) return send(200, out); res.writeHead(202); return res.end(); }
        const out = await handle(msg);
        if (out) return send(200, out);
        res.writeHead(202); return res.end();
      }
      if (p.startsWith('/api/')) {
        if (!authed) return send(401, { error: 'Missing or wrong token' });
        if (p === '/api/events') {
          res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' }); res.write(': hi\n\n');
          const on = (e) => { if (res.writable) res.write(`data: ${JSON.stringify(e)}\n\n`); }, beat = setInterval(() => res.write(': \n\n'), 20000);
          forge.on('event', on); req.on('close', () => { forge.off('event', on); clearInterval(beat); }); return;
        }
        for (const [method, re, fn] of routes) {
          const m = p.match(re);
          if (m && method === req.method) { const value = await fn(m.slice(1), req, url, res); if (!res.headersSent) send(200, value); return; }
        }
        return send(404, { error: 'Not found' });
      }
      if (!authed) { res.writeHead(401, { 'content-type': 'text/plain' }); return res.end('Open SkillTube from its app.'); }
      const file = path.normalize(path.join(UI, p === '/' ? 'index.html' : decodeURIComponent(p)));
      if (!file.startsWith(UI + path.sep)) return send(404, { error: 'Not found' });
      const data = await readFile(file).catch(() => null);
      if (!data) return send(404, { error: 'Not found' });
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'content-security-policy': CSP, 'referrer-policy': 'strict-origin-when-cross-origin', 'x-content-type-options': 'nosniff', 'cache-control': 'no-cache' });
      res.end(data);
    } catch (e) {
      if (!(e instanceof AppError)) console.error(e);
      if (!res.headersSent) send(e.status || 500, { error: e.message, code: e.code || 'unexpected' }); else res.end();
    }
  });
  server.requestTimeout = 0;
  const listen = (n) => new Promise((ok, no) => { server.once('error', no); server.listen(n, '127.0.0.1', () => { server.off('error', no); ok(server.address().port); }); });
  ctx.port = await listen(port).catch((e) => { if (e.code !== 'EADDRINUSE') throw e; return listen(0); });
  return { server, port: ctx.port, token, url: `http://127.0.0.1:${ctx.port}/?t=${token}` };
}
