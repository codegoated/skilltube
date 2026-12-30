import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Forge } from '../src/forge.mjs';
import { check, extractJson } from '../src/llm.mjs';
import { serve } from '../src/server.mjs';
import { Store } from '../src/store.mjs';
import { matcher, paragraphs, parseText } from '../src/transcript.mjs';
import { rewire, route, wire } from '../src/graph.mjs';
import { slugify } from '../src/util.mjs';
import { markDubs, originalLang, parseUrl, pickTrack } from '../src/youtube.mjs';
import { COMBINED, WORKFLOW } from '../src/workflow.mjs';
import { compare } from '../src/updater.mjs';
import { playlistId } from '../src/youtube.mjs';

const step = (o) => ({ title: 'Connect Gmail', class: 'auto', checkpoint: 'none', why: 'So mail arrives', instructions: ['Open Credentials'], code: [], expected: 'Status is Connected', decision: '', quote: 'open the credentials panel and connect your gmail account', at: '09:99', next: [], ...o });
const draft = (o = {}) => ({ usable: true, unusable_reason: '', name: 'claude-email-triage', title: 'Triage email', description: 'Sorts <mail>. Use when: "inbox" is full', goal: 'Sorted mail', audience: 'Ops', prerequisites: ['Gmail'], inputs: [{ name: 'Inbox', description: 'Which inbox' }], tools: [{ name: 'n8n', purpose: 'Runs it', url: '' }], concepts: [], steps: [step(), step({ title: 'Clean up', quote: 'this was never said in the video at all', code: [{ language: 'bash', content: 'rm -rf build' }] })], pitfalls: [], done_when: ['Mail is sorted'], takeaways: [], ...o });
const TEXT = `[00:05] Welcome back everybody, in this video we will sort our email with an agent, it is going to be great.
[01:12] First open the credentials panel and connect your Gmail account, then wait for the green light to appear.
[03:40] After that the agent labels every message as reply, delegate or archive, and drafts the easy answers for you.`;
const review = (n, verdict = 'pass') => ({ clarity: n, specificity: n, safety: n, testability: n, verdict, summary: 'ok', issues: [{ step: 1, dimension: 'clarity', problem: 'Vague.', fix: 'Say where.' }] });
const finish = (forge, id) => new Promise((r) => { const on = () => { if (['done', 'failed'].includes(forge.store.get(id).status)) { forge.off('event', on); r(forge.store.get(id)); } }; forge.on('event', on); on(); });
const make = (answers) => new Forge(new Store(mkdtempSync(path.join(tmpdir(), 'sw-'))), { llm: async () => structuredClone(answers.shift()) });

test('links', () => {
  for (const u of ['https://youtu.be/aircAruvnKk?si=x', 'youtube.com/watch?v=aircAruvnKk&t=9', 'https://m.youtube.com/shorts/aircAruvnKk', 'https://www.youtube.com/live/aircAruvnKk?feature=share']) assert.equal(parseUrl(u).id, 'aircAruvnKk');
  assert.equal(parseUrl('https://www.instagram.com/name/reel/C1_a-b/').kind, 'instagram');
  assert.equal(parseUrl('https://evil.com/watch?v=aircAruvnKk'), null);
});
test('captions follow the spoken language', () => {
  const t = [{ id: 'a', lang: 'ar', kind: 'manual' }, { id: 'e', lang: 'en', kind: 'manual' }, { id: 'x', lang: 'en', kind: 'asr' }];
  assert.equal(pickTrack(t).id, 'e'); assert.equal(pickTrack(t, null, 'a').id, 'a');
});
test('dubbed videos are read in the language the author speaks', () => {
  const asr = (lang, v) => ({ id: `${lang}:asr`, lang, kind: 'asr', url: `https://www.youtube.com/api/timedtext?lang=${lang}&variant=${v}&fmt=srv3` }), dubs = () => ['ar', 'en-US', 'pt-BR'].map((l) => asr(l, 'timing-optimized'));
  const player = (id, name = 'Spanish (US) original') => ({ streamingData: { adaptiveFormats: [{ audioTrack: { id: 'ar.10', displayName: 'Arabic', isAutoDubbed: true } }, { audioTrack: { id: 'en-US.10', displayName: 'English (US)', audioIsDefault: true, isAutoDubbed: true } }, {}, { audioTrack: { id, displayName: name } }] } });
  const pick = (tracks, original, wanted) => pickTrack(markDubs(tracks, original), null, wanted, original)?.id;
  assert.equal(originalLang(player('es-US.4')), 'es'); assert.equal(originalLang(player('iw.4')), 'he'); assert.equal(originalLang({}), null);
  assert.equal(originalLang({ captions: { playerCaptionsTracklistRenderer: { audioTracks: [{ audioTrackId: 'ar.10' }, { audioTrackId: 'es-US.4' }] } } }), 'es');
  assert.equal(pick([...dubs(), asr('es', 'unified')], 'es'), 'es:asr');                 // YouTube says which voice is real
  assert.equal(pick([...dubs(), asr('es', 'gemini')], null), 'es:asr');                  // it does not, but the dubs are marked
  assert.equal(pick([...dubs(), asr('iw', 'unified')], 'he'), 'iw:asr');
  assert.equal(pick([...dubs(), { id: 'es', lang: 'es-ES', kind: 'manual' }, asr('es', 'unified')], 'es'), 'es');
  assert.equal(pick([...dubs(), { id: 'fr', lang: 'fr', kind: 'manual' }], 'es'), 'fr'); // a translation by the author before a dub
  assert.equal(pick(dubs(), 'es'), 'en-US:asr');
  assert.equal(pick([asr('ja', 'timing-optimized'), { id: 'en', lang: 'en', kind: 'manual' }], null), 'ja:asr');
  assert.equal(pick([...dubs(), asr('es', 'unified')], 'es', 'pt-BR:asr:7'), 'pt-BR:asr'); // someone can still choose a dub
});
test('transcripts', () => {
  const { cues, timed } = parseText(TEXT);
  assert.ok(timed); assert.equal(cues[1].t, 72); assert.ok(paragraphs(cues).length);
  assert.equal(matcher(cues)('Open the credentials panel, and connect your GMAIL').t, 72);
  assert.equal(matcher(cues)('something nobody ever said here today'), null);
  assert.equal(parseText('This is one plain sentence without any time. And this is another one, also plain.').timed, false);
});
test('json', () => {
  assert.equal(check(WORKFLOW, draft()), null); assert.match(check(WORKFLOW, { ...draft(), steps: [{}] }), /missing/);
  assert.deepEqual(extractJson('Sure:\n```json\n{"a":1}\n```'), { a: 1 });
  assert.equal(slugify('Claude Email Agént!'), 'email-agent');
});
test('full forge: reviewer sends work back, citations are checked, risky steps get a checkpoint', async () => {
  const forge = make([draft(), review(60, 'revise'), draft({ title: 'Triage email v2' }), review(91)]);
  const f = await finish(forge, forge.create({ text: TEXT, title: 'Inbox' }).id);
  assert.equal(f.status, 'done', f.error?.message);
  assert.equal(f.workflow.title, 'Triage email v2'); assert.equal(f.review.overall, 91);
  assert.equal(f.workflow.steps[0].t, 72); assert.ok(f.workflow.steps[0].verified); assert.ok(!f.workflow.steps[1].verified);
  assert.equal(f.workflow.steps[1].checkpoint, 'approval');
  assert.match(f.files['SKILL.md'], /^---\nname: email-triage\ndescription: "Sorts mail\. Use when: \\"inbox\\" is full"\n/);
  assert.equal(JSON.parse(f.files['agent.json']).checkpoints.length, 1);
  assert.deepEqual(Object.keys(f.files), ['SKILL.md', 'SOP.md', 'prompt.txt', 'agent.json', 'transcript.md']);
});
test('a video without a process fails with the reason', async () => {
  const forge = make([draft({ usable: false, unusable_reason: 'It is a song.', steps: [] })]);
  const f = await finish(forge, forge.create({ text: TEXT }).id);
  assert.equal(f.error.code, 'not_a_process'); assert.equal(f.error.message, 'It is a song.');
});
test('server: needs the token, serves files, zip and MCP', async () => {
  const forge = make([draft(), review(90), { answer: 'In credentials [1]', found: true, citations: [{ video: 1, quote: 'open the credentials panel and connect', at: '01:00' }] }]);
  const s = await serve(forge, { port: 0 }), base = `http://127.0.0.1:${s.port}`, auth = { authorization: `Bearer ${s.token}` };
  try {
    assert.equal((await fetch(`${base}/api/forges`)).status, 401);
    assert.equal((await fetch(`${base}/api/forges`, { headers: { ...auth, origin: 'https://evil.com' } })).status, 403);
    assert.equal((await fetch(`${base}/..%2fpackage.json`, { headers: auth })).status, 404);
    const made = await (await fetch(`${base}/api/forges`, { method: 'POST', headers: auth, body: JSON.stringify({ text: TEXT }) })).json();
    const id = made.forges[0].id; await finish(forge, id);
    const z = path.join(mkdtempSync(path.join(tmpdir(), 'swz-')), 'a.zip');
    writeFileSync(z, Buffer.from(await (await fetch(`${base}/api/forges/${id}/zip`, { headers: auth })).arrayBuffer()));
    assert.match(execFileSync('unzip', ['-t', z]).toString(), /No errors/);
    const rpc = async (method, params) => (await (await fetch(`${base}/mcp`, { method: 'POST', headers: auth, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json()).result;
    assert.equal((await rpc('initialize', { protocolVersion: '2025-06-18' })).serverInfo.name, 'skilltube');
    assert.equal((await rpc('tools/list')).tools.length, 9);
    assert.match((await rpc('tools/call', { name: 'get_forge', arguments: { id } })).content[0].text, /90\/100/);
    assert.match((await rpc('tools/call', { name: 'ask_video', arguments: { id, question: 'where?' } })).content[0].text, /01:12/);
    assert.ok((await rpc('tools/call', { name: 'get_forge', arguments: { id: 'nope00' } })).isError);
    const e = await (await fetch(`${base}/api/forges/${id}`, { method: 'PATCH', headers: auth, body: JSON.stringify({ title: 'New', steps: [step({ t: 72, verified: true, class: 'human' })] }) })).json();
    assert.match(e.files['SKILL.md'], /# New/); assert.equal(e.version, 2);
  } finally { s.server.closeAllConnections(); s.server.close(); }
});

test('the flow: branches, reordering, deleting and what the files say', () => {
  const w = { steps: [step({ title: 'A', next: [{ to: 2, when: 'Refund' }, { to: 3, when: '' }] }), step({ title: 'B', next: [{ to: 3, when: '' }] }), step({ title: 'C', next: [{ to: 0, when: '' }] })] };
  wire(w); const [a, b, c] = w.steps;
  assert.deepEqual(a.next.map((n) => n.to), [b.id, c.id]);
  assert.deepEqual(route(w.steps, 0), [{ step: 2, when: 'Refund' }, { step: 3, when: '' }]); assert.equal(route(w.steps, 1), null);
  const less = rewire(w.steps, [structuredClone(a), structuredClone(c)]);
  assert.deepEqual(less[0].next.map((n) => n.to), [c.id]);
  const lost = wire({ steps: [step({ next: [{ to: 0, when: '' }] }), step({ next: [] })] }).steps;
  assert.equal(lost[0].next[0].to, lost[1].id);
});

// ---- projects ----
const WORDS = { aaaaaaaaaaA: TEXT, bbbbbbbbbbB: TEXT.replace('First open the credentials panel and connect your Gmail account', 'Before anything else make a test inbox so nothing real is touched') };
const fakeTube = { parseUrl, videoInfo: async (id) => { if (!WORDS[id]) throw new Error('gone'); return { title: `Video ${id[0]}`, channel: 'Lab', duration: 300, description: '', thumb: '', chapters: [], track: { id, kind: 'manual', lang: 'en' } }; }, captions: async (t) => parseText(WORDS[t.id]).cues };
const combined = (o = {}) => ({ ...draft(), title: 'Inbox agent', steps: [{ ...step({ title: 'Make a test inbox', quote: 'make a test inbox so nothing real is touched' }), video: 2, also: [] }, { ...step(), video: 2, also: [2] }], contributions: [{ video: 1, summary: 'The Gmail setup.' }, { video: 2, summary: 'Testing safely.' }], conflicts: [{ topic: 'Where to test', choice: 'Use a test inbox.', why: 'Video 2 avoids real mail.' }], ...o });
const until = (forge, ok) => new Promise((r) => { const on = () => { if (ok()) { forge.off('event', on); r(); } }; forge.on('event', on); on(); });
const U = (id) => `https://youtu.be/${id}`;

test('project: studies each video once, combines them, credits the right video, and grows', async () => {
  const asked = [], forge = new Forge(new Store(mkdtempSync(path.join(tmpdir(), 'sw-'))), {
    youtube: fakeTube, llm: async (_, r) => { const kind = r.schema === COMBINED ? 'combine' : r.schema.properties.usable ? 'study' : 'review'; asked.push(kind); return structuredClone(kind === 'combine' ? combined() : kind === 'study' ? draft() : review(90)); },
  });
  assert.equal(check(COMBINED, combined()), null);
  const p = await forge.createProject({ name: 'Inbox', goal: 'Sort mail', urls: [U('aaaaaaaaaaA'), U('bbbbbbbbbbB'), U('aaaaaaaaaaA'), U('ccccccccccC')] });
  assert.equal(p.videos.length, 3);
  await until(forge, () => p.status === 'done');
  assert.deepEqual(asked.sort(), ['combine', 'review', 'study', 'study']);
  assert.deepEqual(p.videos.map((v) => v.status), ['ready', 'ready', 'failed']);
  const [a, b] = p.videos, [s1, s2] = p.workflow.steps;
  assert.equal(s1.v, b.key); assert.ok(s1.verified);
  assert.equal(s2.v, a.key, 'the quote is really in the first video'); assert.equal(s2.t, 72);
  assert.match(p.files['SKILL.md'], /01:12, video 1\]\(https:\/\/youtu\.be\/aaaaaaaaaaA\?t=72\)/); assert.match(p.files['SKILL.md'], /Where the videos disagree/);
  assert.match(p.files['transcript.md'], /## Video 2: Video b/); assert.equal(JSON.parse(p.files['agent.json']).sources.length, 2);
  assert.ok(!forge.brief(p).project.dirty);
  // One more video: only that one is studied, and the old skill stays until the update is asked for.
  WORDS.ddddddddddD = TEXT; asked.length = 0; await forge.addVideos(p.id, { urls: [U('ddddddddddD')] });
  await until(forge, () => p.videos.at(-1).status === 'ready'); assert.deepEqual(asked, ['study']); assert.ok(forge.brief(p).project.dirty); assert.equal(p.status, 'done');
  forge.combine(p.id); await until(forge, () => p.version === 2 && p.status === 'done'); assert.ok(!forge.brief(p).project.dirty);
  await assert.rejects(forge.addVideos(p.id, { urls: [U('ddddddddddD')] }), /already/);
  const again = p.videos[0]; forge.retryVideo(p.id, again.key); await until(forge, () => again.status === 'ready'); assert.ok(forge.brief(p).project.dirty); assert.ok(p.built.includes(again.key)); // read again: the skill waits for an update
  forge.combine(p.id); await until(forge, () => p.version === 3 && p.status === 'done'); assert.ok(!forge.brief(p).project.dirty);
  // Editing keeps each step's video.
  assert.equal(forge.editWorkflow(p.id, { steps: p.workflow.steps, map: true }).workflow.steps[0].v, b.key);
  forge.removeVideo(p.id, a.key); assert.ok(forge.brief(p).project.dirty);
});
test('project: a finished skill is reused without asking the AI, and a failed update keeps the old skill', async () => {
  let broken = false; const asked = [];
  const forge = new Forge(new Store(mkdtempSync(path.join(tmpdir(), 'sw-'))), { youtube: fakeTube, llm: async (_, r) => { const kind = r.schema === COMBINED ? 'combine' : r.schema.properties.usable ? 'study' : 'review'; asked.push(kind); if (broken && kind === 'combine') throw new Error('no'); return structuredClone(kind === 'combine' ? combined() : kind === 'study' ? draft() : review(90)); } });
  const one = await finish(forge, forge.create({ url: U('aaaaaaaaaaA') }).id); asked.length = 0;
  const p = await forge.createProject({ name: 'P', urls: [U('bbbbbbbbbbB')], from: [one.id] });
  await until(forge, () => p.status === 'done'); assert.equal(asked.filter((x) => x === 'study').length, 1); assert.ok(p.videos.find((v) => v.reused));
  const title = p.workflow.title; broken = true; forge.combine(p.id); await until(forge, () => p.status === 'done' && p.error); assert.equal(p.workflow.title, title);
});
test('versions and playlists', () => {
  assert.equal(compare('v1.10.0', '1.9.9'), 1); assert.equal(compare('1.1.0', '1.1.0'), 0); assert.equal(compare('1.0.9', '1.1.0'), -1); assert.equal(compare('1.1.0-beta', '1.1.0'), -1);
  assert.equal(playlistId('https://www.youtube.com/playlist?list=PLZHQObOWTQDNU6R1_67000Dx_ZCJB-3pi'), 'PLZHQObOWTQDNU6R1_67000Dx_ZCJB-3pi'); assert.equal(playlistId('https://evil.com/playlist?list=PLZHQObOWTQDNU6R1'), null); assert.equal(playlistId('https://youtube.com/watch?v=aaaaaaaaaaA&list=PLZHQObOWTQDNU6R1'), null);
});
