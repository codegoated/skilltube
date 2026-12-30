import { getLang, setLang, t } from '/i18n.js';
import { FlowMap } from '/map.js';
import { $, clock, h, icon } from '/dom.js';
import { api, confirmBox, copyTo, dialog, doing, fail, menu, closeMenus, pick, save, seg, switcher, tabBar, toast } from '/controls.js';
import { animate, count, EASE, flip, glide, morph, page, reveal, slide } from '/motion.js';
import { newProject, pending, videosTab } from '/project.js';
import { aboutPage } from '/about.js';

const stepsText = (n) => (n === 1 ? t('1 step') : t('{n} steps', { n }));

const KEY = /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl+';
// ---------- state ----------
const S = { settings: null, forges: new Map(), page: 'new', id: null, query: '', tab: 'map', draft: { mode: 'link' }, live: {} };
const CLASS = { ai: ['AI-assisted', 'An AI model does it'], auto: ['Automatable', 'A script or integration does it'], human: ['Human', 'A person does it'] };
const STOP = { none: 'No checkpoint', approval: 'Approval', judgement: 'Expert judgement', legal: 'Legal review', payment: 'Payment', sensitive: 'Sensitive data' };
const FILES = { 'SKILL.md': 'Skill file for agents', 'SOP.md': 'Procedure for people', 'prompt.txt': 'Prompt for any chat', 'agent.json': 'Agent settings', 'transcript.md': 'Everything said' };
const momentUrl = (src, s) => (src.kind === 'youtube' ? `https://youtu.be/${src.id}?t=${Math.floor(s)}` : src.url);

const PAGES = ['new', 'forge', 'connect', 'settings', 'about'];
let trip = 0;
/** Goes to a page. A finished skill is loaded first, so the change of page is one single movement. */
async function go(to, id = null, from) {
  const mine = ++trip, f = id && S.forges.get(id), back = PAGES.indexOf(to) < PAGES.indexOf(S.page); let full = null;
  if (to === 'forge' && f?.title && f.status === 'done') { try { full = await api(`/forges/${id}`); } catch (e) { return fail(e); } if (mine !== trip) return; }
  const same = S.page === to && S.id === id && to === 'forge'; if (same && !full) return;
  page(() => { S.page = to; S.id = id; S.full = full; if (to === 'forge') S.tab = f?.project && !f.title ? 'videos' : 'map'; draw(); }, { hero: from?.querySelector('.pic'), target: () => $('.canvas') || $('.shot'), back });
}
const patchSettings = async (body) => { S.settings = await api('/settings', { method: 'PATCH', body }); look(); };
function look() {
  setLang(S.settings.ui);
  const th = S.settings.theme; document.documentElement.dataset.theme = th === 'system' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : th;
  document.body.classList.toggle('mac', S.settings.platform === 'darwin' && navigator.userAgent.includes('Electron'));
}
matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => S.settings && look());

// ---------- shell ----------
let shell = null, shellMark = () => {};
function draw() {
  closeMenus(); player = null; S.map?.destroy(); S.map = S.paintRun = S.paintVideos = S.paintUpdate = null;
  if (!shell || shell.lang !== getLang()) { shell = { lang: getLang(), side: sidebar(), main: h('main.page') }; shell.mark = shellMark; $('#app').replaceChildren(shell.side, shell.main); }
  shell.mark(); shell.main.replaceChildren(h('div.drag'), ({ new: newPage, forge: forgePage, connect: connectPage, settings: settingsPage, about: () => aboutPage({ S, social, patchSettings }) }[S.page])()); shell.main.scrollTop = 0;
}
// Brand marks from Simple Icons (CC0).
const BRANDS = {
  github: 'M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12',
  instagram: 'M7.0301.084c-1.2768.0602-2.1487.264-2.911.5634-.7888.3075-1.4575.72-2.1228 1.3877-.6652.6677-1.075 1.3368-1.3802 2.127-.2954.7638-.4956 1.6365-.552 2.914-.0564 1.2775-.0689 1.6882-.0626 4.947.0062 3.2586.0206 3.6671.0825 4.9473.061 1.2765.264 2.1482.5635 2.9107.308.7889.72 1.4573 1.388 2.1228.6679.6655 1.3365 1.0743 2.1285 1.38.7632.295 1.6361.4961 2.9134.552 1.2773.056 1.6884.069 4.9462.0627 3.2578-.0062 3.668-.0207 4.9478-.0814 1.28-.0607 2.147-.2652 2.9098-.5633.7889-.3086 1.4578-.72 2.1228-1.3881.665-.6682 1.0745-1.3378 1.3795-2.1284.2957-.7632.4966-1.636.552-2.9124.056-1.2809.0692-1.6898.063-4.948-.0063-3.2583-.021-3.6668-.0817-4.9465-.0607-1.2797-.264-2.1487-.5633-2.9117-.3084-.7889-.72-1.4568-1.3876-2.1228C21.2982 1.33 20.628.9208 19.8378.6165 19.074.321 18.2017.1197 16.9244.0645 15.6471.0093 15.236-.005 11.977.0014 8.718.0076 8.31.0215 7.0301.0839m.1402 21.6932c-1.17-.0509-1.8053-.2453-2.2287-.408-.5606-.216-.96-.4771-1.3819-.895-.422-.4178-.6811-.8186-.9-1.378-.1644-.4234-.3624-1.058-.4171-2.228-.0595-1.2645-.072-1.6442-.079-4.848-.007-3.2037.0053-3.583.0607-4.848.05-1.169.2456-1.805.408-2.2282.216-.5613.4762-.96.895-1.3816.4188-.4217.8184-.6814 1.3783-.9003.423-.1651 1.0575-.3614 2.227-.4171 1.2655-.06 1.6447-.072 4.848-.079 3.2033-.007 3.5835.005 4.8495.0608 1.169.0508 1.8053.2445 2.228.408.5608.216.96.4754 1.3816.895.4217.4194.6816.8176.9005 1.3787.1653.4217.3617 1.056.4169 2.2263.0602 1.2655.0739 1.645.0796 4.848.0058 3.203-.0055 3.5834-.061 4.848-.051 1.17-.245 1.8055-.408 2.2294-.216.5604-.4763.96-.8954 1.3814-.419.4215-.8181.6811-1.3783.9-.4224.1649-1.0577.3617-2.2262.4174-1.2656.0595-1.6448.072-4.8493.079-3.2045.007-3.5825-.006-4.848-.0608M16.953 5.5864A1.44 1.44 0 1 0 18.39 4.144a1.44 1.44 0 0 0-1.437 1.4424M5.8385 12.012c.0067 3.4032 2.7706 6.1557 6.173 6.1493 3.4026-.0065 6.157-2.7701 6.1506-6.1733-.0065-3.4032-2.771-6.1565-6.174-6.1498-3.403.0067-6.156 2.771-6.1496 6.1738M8 12.0077a4 4 0 1 1 4.008 3.9921A3.9996 3.9996 0 0 1 8 12.0077',
  x: 'M14.234 10.162 22.977 0h-2.072l-7.591 8.824L7.251 0H.258l9.168 13.343L.258 24H2.33l8.016-9.318L16.749 24h6.993zm-2.837 3.299-.929-1.329L3.076 1.56h3.182l5.965 8.532.929 1.329 7.754 11.09h-3.182z',
};
const social = (name, label, href) => { const a = h('a', { href, target: '_blank', rel: 'noopener', tip: label, 'aria-label': label }), s = icon('x'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'brandmark'); s.firstChild.setAttribute('d', BRANDS[name]); a.append(s); return a; };
function sidebar() {
  const list = h('div.lib'), hover = glide(list, '.item'), foot = h('div.foot'), rows = new Map();
  const fill = () => {
    const q = S.query.toLowerCase().split(/\s+/).filter(Boolean);
    const all = [...S.forges.values()].sort((a, b) => b.createdAt - a.createdAt), hits = all.filter((f) => q.every((w) => `${f.title || ''} ${f.source.title} ${f.source.channel || ''}`.toLowerCase().includes(w)));
    // Only rows that changed are rebuilt, so the list never blinks while a skill is being made.
    const next = hits.map((f) => { const key = JSON.stringify([f.title, f.source.title, f.source.thumb, stateText(f), working(f), f.project?.videos.map((v) => v.source.thumb).slice(0, 2)]), old = rows.get(f.id); if (old?.dataset.sig === key) return old; const el = row(f); el.dataset.sig = key; el.dataset.key = f.id; rows.set(f.id, el); return el; });
    const same = next.length && next.length === list.querySelectorAll('.item').length && next.every((x, i) => list.querySelectorAll('.item')[i] === x);
    if (!same) { hover.reset(); flip(list, () => list.replaceChildren(...(next.length ? next : [h('p.empty', null, all.length ? t('Nothing matches.') : t('Your skills will appear here.'))]))); }
    mark();
  };
  const navs = [['connect', 'plug', t('Connect agents')], ['settings', 'gear', t('Settings'), `${KEY},`], ['about', 'info', t('About')]].map(([k, ic, label, key]) => h('button.nav', { 'data-page': k, onclick: () => go(k) }, icon(ic), label, k === 'about' && h('span.news', { hidden: true }), key && h('kbd', null, key)));
  const on = h('span.navon', { 'aria-hidden': 'true' }); foot.append(on, ...navs); glide(foot, '.nav');
  const mark = () => {
    list.querySelectorAll('.item').forEach((el) => { const yes = S.page === 'forge' && el.dataset.key === S.id; el.classList.toggle('on', yes); if (yes) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current'); });
    const cur = navs.find((n) => n.dataset.page === S.page); navs.forEach((n) => n.classList.toggle('on', n === cur)); on.style.opacity = cur ? 1 : 0; if (cur) requestAnimationFrame(() => { on.style.transform = `translateY(${cur.offsetTop}px)`; });
    foot.querySelector('.news').hidden = !['available', 'ready'].includes(S.update?.status);
  };
  S.fillLib = fill; setTimeout(() => { fill(); shell && (shell.mark = mark); }); shellMark = mark;
  return h('aside.side', null,
    h('button.brand', { onclick: () => go('new'), 'aria-label': 'SkillTube' }, h('img.mk', { src: '/mark.png', alt: '' }), h('img.wm', { src: '/wordmark.png', alt: '' })),
    h('button.btn.new', { tip: `${KEY}N`, onclick: () => { S.draft = { mode: 'link' }; go('new'); } }, icon('plus'), t('New skill')),
    h('div.find', null, icon('search'), h('input', { value: S.query, placeholder: t('Search your library'), 'aria-label': t('Search your library'), oninput: (e) => { S.query = e.target.value; fill(); } })),
    list, foot);
}
const miniTrack = (f) => h('div.track', { 'aria-hidden': 'true' }, (f.steps || []).map((s) => h('i', { class: s.class, style: `left:${Math.min(99, (s.t / (f.source.duration || 1)) * 100)}%` })));
const thumb = (f, cls) => (f.source.thumb ? h(`img.${cls}`, { src: f.source.thumb.replace('hqdefault', 'mqdefault'), alt: '', loading: 'lazy' }) : h(`span.${cls}`, null, icon(f.source.kind === 'text' ? 'edit' : 'play')));
const working = (f) => ['queued', 'running'].includes(f.status) || (f.project && pending(f) > 0);
const stateText = (f) => {
  if (f.project && f.status !== 'running' && f.status !== 'queued') { const n = f.project.videos.length, left = pending(f); if (left) return t('Studying {a} of {b}', { a: n - left, b: n }); return [f.title && stepsText(f.steps.length), n === 1 ? t('1 video') : t('{n} videos', { n })].filter(Boolean).join(', '); }
  return f.status === 'done' ? stepsText(f.steps.length) : t({ queued: 'Waiting', running: 'Working', failed: f.error?.code === 'cancelled' ? 'Cancelled' : 'Failed' }[f.status]);
};
const pile = (f, cls) => (f.project ? h(`span.${cls}.pile`, null, f.project.videos.filter((v) => v.source.thumb).slice(0, 3).reverse().map((v) => h('img', { src: v.source.thumb.replace('hqdefault', 'mqdefault'), alt: '', loading: 'lazy', draggable: false })), !f.project.videos.some((v) => v.source.thumb) && icon('stack')) : thumb(f, cls));
const row = (f) => h('button.item', { onclick: () => go('forge', f.id) }, pile(f, 'mini'), h('span', null, h('b', null, f.title || f.source.title), h('small', null, working(f) && h('span.busy'), stateText(f))));
function shelf() {
  const all = [...S.forges.values()].filter((f) => f.status === 'done' && f.title).sort((a, b) => b.createdAt - a.createdAt).slice(0, 9);
  return all.length > 0 && h('section.shelf', null, h('div.row', null, h('h2', null, t('Your latest skills'))), h('div.cards', null, all.map((f, i) => h('button.card', { style: `animation-delay:${i * 35}ms`, onclick: (e) => go('forge', f.id, e.currentTarget) }, h('span.pic', null, pile(f, 'big'), h('span.len.num', null, f.project ? [icon('stack'), f.project.videos.length] : clock(f.source.duration))), f.project ? h('div.track', { class: 'mix' }, f.steps.map((x) => h('i', { class: x.class }))) : miniTrack(f), h('b', null, f.title), h('small.num', null, [stepsText(f.steps.length), f.score != null && `${f.score}/100`].filter(Boolean).join(', '))))));
}

// ---------- new ----------
const LANGS = () => [['video', t('Same as the video')], ['en', t('English')], ['es', t('Spanish')]];
const SPOKEN = () => [['auto', t('Detect')], ['en-US', t('English')], ['es-US', t('Spanish')], ['pt-BR', t('Portuguese')], ['fr-FR', t('French')], ['de-DE', t('German')], ['it-IT', t('Italian')]];
function newPage() {
  const d = S.draft; d.language ||= S.settings.language;
  const body = h('div'), tabs = tabBar([['link', t('One video')], ['project', t('Project with several videos')], ['find', t('Find on YouTube')], ['text', t('Transcript or file')]], d.mode, (m, dir) => { d.mode = m; fill(); slide(body, dir); });
  const start = async (payload) => { const r = await api('/forges', { method: 'POST', body: { language: d.language, focus: d.focus, speech: d.speech, ...payload } }); r.forges.forEach((f) => S.forges.set(f.id, f)); S.draft = { mode: 'link' }; go('forge', r.forges[0].id); };
  const project = () => newProject({ S, d, langs: LANGS, start: async (b) => { const f = await api('/projects', { method: 'POST', body: { ...b, language: d.language } }); S.forges.set(f.id, f); S.draft = { mode: 'link' }; go('forge', f.id); } });
  const focus = () => h('div', null, h('label', { htmlFor: 'focus' }, t('Focus on (optional)')), h('input.field', { id: 'focus', value: d.focus || '', placeholder: t('For example: only the part about invoices'), oninput: (e) => { d.focus = e.target.value; } }));
  const outLang = () => h('div', null, h('span.lab', null, t('Write the files in')), pick({ box: true, label: t('Write the files in'), options: LANGS(), value: d.language, onpick: (v) => { d.language = v; } }));
  const spoken = () => h('div', null, h('span.lab', null, t('Spoken language')), pick({ box: true, label: t('Spoken language'), options: SPOKEN(), value: d.speech || 'auto', onpick: (v) => { d.speech = v; } }));

  const link = () => {
    const card = h('div'), btn = h('button.btn.main.big', { onclick: () => submit() }, t('Make skill'));
    let ctl, timer, info = null;
    const links = () => (d.url || '').split(/[\s,]+/).filter((x) => /[.\/]/.test(x));
    const submit = () => doing(btn, async () => { const l = links(); if (!l.length) return area.focus(); await start(l.length > 1 ? { urls: l } : { url: l[0], track: d.track }); });
    const swap = (...k) => morph(card, () => { card.replaceChildren(...k); }), playlist = (u) => /[?&]list=/.test(u) && /\/playlist/.test(u);
    const look = (now) => {
      clearTimeout(timer); ctl?.abort(); info = null; d.track = undefined;
      const l = links(); btn.textContent = l.length > 1 ? t('Make {n} skills', { n: l.length }) : t('Make skill'); btn.disabled = !l.length;
      if (l.some(playlist)) { S.draft = { mode: 'project', paste: l, language: d.language }; tabs.choose('project'); return; }
      area.style.height = 'auto'; area.style.height = `${Math.min(180, area.scrollHeight)}px`;
      if (l.length !== 1) return swap(l.length ? h('div.several', null, h('span.tile', null, icon('merge')), h('div.grow', null, h('h3', null, t('Want one skill that knows all of them?')), h('p.mute', null, t('A project takes the best of each video and joins it.'))), h('button.btn.main', { onclick: () => { S.draft = { mode: 'project', paste: l, language: d.language }; tabs.choose('project'); } }, t('Combine them'))) : h('p.hint', null, t('Paste several links, one per line, to combine them or make several skills at once.')));
      timer = setTimeout(async () => {
        ctl = new AbortController(); swap(h('div.pre.wait', { 'aria-label': t('Reading the video') }, h('span.bone', { style: 'aspect-ratio:16/9' }), h('div', null, h('span.bone', { style: 'width:80%;height:18px' }), h('span.bone', { style: 'width:45%;height:13px;margin-top:10px' }), h('span.bone', { style: 'width:100%;height:36px;margin-top:22px' }))));
        try { info = await api(`/preview?url=${encodeURIComponent(l[0])}`, { signal: ctl.signal }); } catch (e) { if (e.name !== 'AbortError') swap(h('div.note', null, t(e.message))); return; }
        const cap = info.tracks.length ? h('div', null, h('span.lab', null, t('Captions')), pick({ box: true, label: t('Captions'), value: info.track.id, options: info.tracks.map((x) => [x.id, x.label.replace(/\s*\(auto-generated\)/, ''), x.dub ? t('dubbed') : x.kind === 'asr' ? t('automatic') : null]), onpick: (v) => { d.track = v; } })) : spoken();
        swap(h('div.pre', null, info.thumb ? h('img', { src: info.thumb, alt: '' }) : h('div'), h('div', null, h('h3', null, info.title), h('p.mute.num', null, [info.channel, info.duration && clock(info.duration)].filter(Boolean).join(', ')), !info.tracks.length && h('p.hint', null, info.kind === 'instagram' ? t('Reels are transcribed on this computer.') : t('No captions. The speech will be transcribed on this computer.')), h('div.opts', null, h('div.two', null, cap, outLang()), focus()))));
      }, now ? 0 : 350);
    };
    const area = h('textarea', { rows: 1, value: d.url || '', placeholder: t('YouTube or Instagram reel link'), 'aria-label': t('Video link'), spellcheck: false, oninput: (e) => { d.url = e.target.value; look(); }, onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey && links().length < 2 && links().length) { e.preventDefault(); submit(); } } });
    setTimeout(() => { area.focus(); look(true); });
    return [h('div.paste', null, area, btn), card];
  };
  const find = () => {
    const out = h('div'), btn = h('button.btn.main.big', { onclick: () => search() }, t('Search'));
    const show = () => out.replaceChildren(...(d.found || []).map((v, i) => h('div.hit', { style: `--i:${Math.min(i, 12)}` }, h('img', { src: v.thumb, alt: '', loading: 'lazy' }), h('div', null, h('h3', null, v.title), h('p.mute', null, [v.channel, v.length, v.views, v.published].filter(Boolean).join(', '))), h('button.btn', { onclick: () => { d.url = v.url; tabs.choose('link'); } }, t('Use this video')))));
    const search = () => d.q?.trim() && doing(btn, async () => { d.found = (await api(`/search?q=${encodeURIComponent(d.q)}`)).videos; show(); if (!d.found.length) out.replaceChildren(h('p.hint', null, t('Nothing matches.'))); });
    const inp = h('input', { value: d.q || '', placeholder: t('What do you want to learn?'), 'aria-label': t('What do you want to learn?'), oninput: (e) => { d.q = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') search(); } });
    show(); setTimeout(() => inp.focus());
    return [h('div.paste', null, inp, btn), out];
  };
  const text = () => {
    const area = h('textarea.field', { rows: 8, value: d.text || '', style: 'margin-top:18px', placeholder: t('Paste a transcript, or drop an .srt, .vtt or .txt file here'), 'aria-label': t('Transcript'), oninput: (e) => { d.text = e.target.value; } });
    const btn = h('button.btn.main.big', { onclick: () => doing(btn, () => start({ text: d.text || ' ', title: d.title })) }, t('Make skill'));
    const file = h('button.btn', { onclick: () => doing(file, async () => { const { path } = await api('/pick/media', { method: 'POST' }); if (path) await start({ file: path, title: d.title }); }) }, icon('folder'), t('Choose a video or audio file'));
    return [area, h('div.opts', null, h('div.two', null, h('div', null, h('label', { htmlFor: 'ttl' }, t('Name of the video')), h('input.field', { id: 'ttl', value: d.title || '', oninput: (e) => { d.title = e.target.value; } })), outLang()), focus()), h('div.row.wrap', { style: 'margin-top:16px' }, btn, S.settings.speech && file), S.settings.speech && h('p.hint', null, t('Video and audio files are transcribed on this computer. Nothing is uploaded.'))];
  };
  const fill = () => body.replaceChildren(...{ link, project, find, text }[d.mode]().flat(9).filter(Boolean));
  fill();
  return h('div.col.wide', null, h('h1', null, t('Turn a tutorial into a skill your agent can follow')), h('p.lead', null, t('Paste a video link. SkillTube reads what was said, maps every step and writes the files.')), tabs, body,
    shelf() || h('section.shelf', null, h('h2', null, t('What you get')), h('div.kinds', null, [['SKILL.md', 'The skill file for Claude, Codex, Cursor and other agents'], ['SOP.md', 'A standard operating procedure for people'], ['prompt.txt', 'A prompt to paste into any chat'], ['agent.json', 'Settings for agent frameworks and n8n'], ['transcript.md', 'Everything said, linked to its moment']].map(([a, b]) => h('div', null, h('b', null, a), h('p', null, t(b)))))));
}
// ---------- forge ----------
let current = null, player = null;
function forgePage() {
  const box = h('div.forge.novideo'), f = S.forges.get(S.id);
  if (!f) { S.page = 'new'; return newPage(); }
  if (['queued', 'running'].includes(f.status) || (f.status === 'failed' && !f.project)) { current = null; return makingPage(S.id); }
  if (!f.title) { current = null; return collecting(f); }
  if (S.full?.id === S.id) { current = S.full; S.full = null; paintForge(box); }
  else api(`/forges/${S.id}`).then((full) => { if (S.id !== full.id || !box.isConnected) return; current = full; paintForge(box); }).catch(fail);
  return box;
}
const combineNow = async (id) => { S.live[id] = {}; S.forges.set(id, await api(`/projects/${id}/combine`, { method: 'POST' })); if (S.page === 'forge' && S.id === id) page(draw); };
/** A project before its first skill exists. */
function collecting(f) {
  return h('div.col.wide.top', null, h('header.hd', null, h('div.grow', null, h('h1', { style: 'font-size:27px' }, f.source.title), f.project.focus && h('p.mute', { style: 'margin-top:6px' }, f.project.focus)), h('div.acts', null, h('button.btn.bare', { onclick: () => remove(f) }, icon('trash'), t('Delete')))),
    f.error && f.error.code !== 'cancelled' && h('div.note', { style: 'margin:0 0 14px' }, h('h3', null, t('This one did not work')), h('p', null, t(f.error.message))),
    videosTab({ S, id: f.id, combine: () => combineNow(f.id) }));
}
function runView(f) {
  const order = f.project ? ['merge', 'review', 'write'] : ['read', 'map', 'review', 'write'], at = order.indexOf(f.stage), L = S.live[f.id] || {}, st = f.stages || {}, bad = f.status === 'failed';
  const NOTES = { tool: 'Getting the video reader (first time only)', audio: 'Getting the audio', speech: 'Transcribing the speech', model: 'Getting the language model for speech (first time only)' };
  const info = {
    read: ['Transcriber', st.read?.words ? t('{n} words read', { n: st.read.words.toLocaleString(getLang()) }) : st.read?.note ? t(NOTES[st.read.note]) : t('Reads the captions or the speech')],
    map: ['Mapper', st.map?.steps ? t('{n} steps mapped', { n: st.map.steps }) : f.stage === 'map' && !bad ? [st.map?.part && t('Part {a} of {b}', { a: st.map.part[0], b: st.map.part[1] }), L.titles?.length ? t('{n} steps so far', { n: L.titles.length }) : !st.map?.part && t('Finds the steps and decides who does each one')].filter(Boolean).join(', ') : t('Finds the steps and decides who does each one')],
    review: ['Reviewer', !S.settings.review ? t('Turned off in Settings') : st.review?.sentBack ? (f.stage === 'review' ? t('Sent the draft back at {n}/100 and is checking the fixes', { n: st.review.first }) : t('Sent the draft back once')) : t('Scores the skill against the video')],
    write: ['Writer', t('Writes the five files')],
    merge: ['Combiner', st.merge?.steps ? t('{n} steps joined', { n: st.merge.steps }) : L.titles?.length ? t('{n} steps so far', { n: L.titles.length }) : t('Takes the best of each video')],
  };
  const pct = bad ? 0 : { merge: 12 + Math.min(50, (L.titles?.length || 0) * 4), read: 8 + (L.fraction || 0) * 22, map: 34 + Math.min(34, (L.titles?.length || 0) * 3), review: 78, write: 97 }[f.stage];
  const head = [h('div.pre', { style: 'animation:none;margin-top:0' }, h('div.shot', { style: `--w:${pct}%` }, f.project ? pile(f, 'big') : f.source.thumb ? h('img', { src: f.source.thumb, alt: '', style: 'width:100%;aspect-ratio:16/9;object-fit:cover;display:block' }) : h('div', { style: 'aspect-ratio:16/9;background:var(--soft)' })), h('div', null, h('h2', null, f.source.title), h('p.mute.num', { style: 'margin-top:4px' }, [f.project && t('{n} videos', { n: f.project.videos.length }), f.source.channel, f.source.duration && clock(f.source.duration)].filter(Boolean).join(', ')),
      h('div.row', { style: 'margin-top:18px' }, bad ? [h('button.btn.main', { onclick: (e) => doing(e.currentTarget, async () => { S.live[f.id] = {}; await api(`/forges/${f.id}/retry`, { method: 'POST' }); }) }, icon('redo'), t('Try again')), h('button.btn.bare', { onclick: () => remove(f) }, t('Delete'))]
        : [h('button.btn', { onclick: (e) => doing(e.currentTarget, () => api(`/forges/${f.id}/cancel`, { method: 'POST' })) }, t('Stop')), h('span.hint', { style: 'margin:0' }, t('You can leave this screen. It keeps going.'))]))),
    bad && h('div.note', null, h('h3', null, f.error?.code === 'cancelled' ? t('Cancelled') : t('This one did not work')), f.error?.code !== 'cancelled' && h('p', null, t(f.error?.message || '')))].filter(Boolean);
  const stateOf = (i) => (f.status === 'queued' ? '' : i < at ? 'ok' : i === at ? (bad ? 'bad' : 'now') : '');
  const unit = (cls, ic, title, sub, st2) => h('div.unit', { class: cls }, h('span.tile', null, icon(cls === 'ok' ? 'check' : ic)), h('h3', null, title), h('p', null, sub), st2);
  const wireTo = (cls, back) => h('span.wire', { class: `${cls}${back ? ' back' : ''}`, 'aria-hidden': 'true' });
  const time = (k, i) => (st[k]?.start ? h('span.num.mute', { 'data-clock': !st[k].end && stateOf(i) === 'now' ? st[k].start : '' }, clock(((st[k].end || Date.now()) - st[k].start) / 1000)) : null);
  const icons = { merge: 'merge', read: 'text', map: 'tidy', review: 'eye', write: 'edit' };
  const pipe = [f.project ? unit('ok', 'stack', t('Videos'), t('{n} studied', { n: f.project.videos.filter((v) => v.status === 'ready').length })) : unit('ok', 'video', t('Video'), f.source.kind === 'youtube' ? 'YouTube' : f.source.kind === 'instagram' ? 'Instagram' : t('File')), ...order.flatMap((k, i) => [wireTo(stateOf(i), k === 'review' && f.stage === 'review' && st.review?.sentBack), unit(stateOf(i), icons[k], t(info[k][0]), info[k][1], time(k, i))]), wireTo(''), unit('', 'files', t('Files'), '5')];
  return { head, pipe, key: JSON.stringify([f.status, f.stage, st, f.source, L.titles?.length, Math.round((L.fraction || 0) * 50), f.error]) };
}
const nth = (key) => { const v = S.forges.get(S.id)?.project?.videos, i = v ? v.findIndex((x) => x.key === key) : -1; return i < 0 ? null : i + 1; };
const deps = () => ({ h, icon, t, clock, classes: CLASS, stops: STOP, when: (s) => (nth(s.v) ? `${clock(s.t)} · V${nth(s.v)}` : clock(s.t)) });
function makingPage(id) {
  const head = h('div'), pipe = h('div.pipe', { 'aria-live': 'polite' }), host = h('div.livemap', { hidden: true }); let last = '', shown = '';
  S.paintRun = () => {
    if (S.id !== id || S.page !== 'forge') return; const f = S.forges.get(id), v = runView(f); if (v.key === last) return; last = v.key;
    head.replaceChildren(...v.head); const olds = [...pipe.children], cls = olds.map((x) => x.className); pipe.replaceChildren(...v.pipe); if (olds.length) [...pipe.children].forEach((x, i) => { if (cls[i] !== x.className && x.classList.contains('ok')) x.classList.add('fresh'); });
    const L = S.live[id] || {}, reading = f.stage === 'read' || f.status === 'queued';
    const steps = reading ? [] : L.titles?.length && ['map', 'merge'].includes(f.stage) ? L.titles.map((x, i, all) => ({ id: `s${i}`, title: x.title, class: x.class, checkpoint: 'none', next: [{ to: i + 1 < all.length ? `s${i + 1}` : 'end', when: '' }] })) : f.steps || [];
    const sig = JSON.stringify(steps); if (sig === shown) return; shown = sig; host.hidden = !steps.length;
    if (!steps.length) return;
    if (S.map) S.map.set(steps); else { S.map = new FlowMap(deps(), { steps, source: f.source, readonly: true }); host.append(S.map.el); requestAnimationFrame(() => S.map?.fit()); }
  };
  S.paintRun(); return h('div.forge', null, head, pipe, host);
}
setInterval(() => document.querySelectorAll('[data-clock]').forEach((e) => { if (e.dataset.clock) e.textContent = clock((Date.now() - e.dataset.clock) / 1000); }), 1000);

const remove = (f) => confirmBox(t('Delete this skill?'), t('Its files and transcript will be removed from this computer. Copies you installed stay where they are.'), t('Delete'), async () => { try { await api(`/forges/${f.id}`, { method: 'DELETE' }); S.forges.delete(f.id); S.fillLib?.(); go('new'); toast(t('Deleted'), { icon: 'trash' }); } catch (e) { fail(e); } }, true);

function paintForge(box) {
  const f = current, src = f.source, w = f.workflow;
  const moreBtn = h('button.btn.sq', { tip: t('More'), onclick: () => menu(moreBtn, [{ icon: 'edit', label: t('Edit name and description'), run: () => editInfo(box) }, src.url && { icon: 'open', label: t('Open the video'), run: () => window.open(src.url) }, !f.project && { icon: 'merge', label: t('Combine with other videos'), sub: t('Starts a project with this one'), run: () => { S.draft = { mode: 'project', title: w.title, from: [S.forges.get(f.id)] }; go('new'); } }, { icon: 'redo', label: f.project ? t('Combine again') : t('Make it again'), run: async () => { S.live[f.id] = {}; try { S.forges.set(f.id, await api(`/forges/${f.id}/retry`, { method: 'POST' })); page(draw); } catch (e) { fail(e); } } }, { icon: 'trash', label: t('Delete'), bad: true, run: () => remove(f) }].filter(Boolean)) }, icon('dots'));
  const tabs = tabBar([['map', t('Map')], f.project && ['videos', t('Videos'), f.project.videos.length], ['steps', t('Steps')], ['files', t('Files')], ['ask', f.project ? t('Ask the videos') : t('Ask the video')], ['transcript', t('Transcript')]].filter(Boolean), S.tab, (k, dir) => { S.tab = k; fill(); slide(right, dir); });
  const right = h('div'), fill = () => { S.map?.destroy(); S.map = S.paintVideos = null; box.classList.toggle('mapping', S.tab === 'map'); right.replaceChildren({ map: mapTab, videos: () => videosTab({ S, id: f.id, conflicts: w.conflicts || [], seek, combine: () => combineNow(f.id) }), steps: stepsTab, files: filesTab, ask: askTab, transcript: transcriptTab }[S.tab](box)); };
  fill();
  box.replaceChildren(
    h('header.hd', null, h('div.grow', null, h('h1', { style: 'font-size:27px' }, w.title), h('p.mute', { style: 'margin-top:6px;max-width:80ch' }, w.goal)), h('div.acts', null, h('button.btn.main', { onclick: () => installBox(f) }, icon('install'), t('Install')), h('button.btn', { onclick: () => save(`/api/forges/${f.id}/zip`) }, icon('load'), t('Download ZIP')), moreBtn)),
    h('div.cols', null, h('div.left', null, videoBox(f), scoreBox(f)), h('div', null, tabs, right)));
}

const embed = (id, at) => `https://www.youtube-nocookie.com/embed/${id}?enablejsapi=1&rel=0&playsinline=1${at == null ? '' : `&autoplay=1&start=${Math.floor(at)}`}&origin=${encodeURIComponent(location.origin)}`;
function videoBox(f) {
  const vids = f.project ? f.project.videos.filter((v) => f.project.built.includes(v.key)) : [{ key: undefined, source: f.source }], bar = h('div'), strip = h('div.strip'); let now = null, marks = [], head = null, dur = 1;
  const frame = vids.some((v) => v.source.kind === 'youtube') ? h('iframe.video', { allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen', title: f.source.title, referrerPolicy: 'strict-origin-when-cross-origin' }) : null;
  const send = (m) => frame.contentWindow?.postMessage(JSON.stringify(m), 'https://www.youtube-nocookie.com');
  const load = (v, at) => {
    now = v; const src = v.source; dur = src.duration || Math.max(1, ...f.workflow.steps.map((s) => s.t));
    if (frame && src.kind === 'youtube') frame.src = embed(src.id, at);
    head = h('span.head', { style: 'left:0;opacity:0' });
    marks = f.workflow.steps.map((s, i) => [s, i]).filter(([s]) => s.v === v.key).map(([s, i], n) => Object.assign(h('button', { class: `${s.class}${s.checkpoint !== 'none' ? ' stop' : ''}`, style: `left:${Math.min(100, (s.t / dur) * 100)}%;--i:${n}`, tip: `${i + 1}. ${s.title} (${clock(s.t)})`, onclick: () => { seek(s.t, s.v); openStep(i); } }), { step: s, at: i }));
    if (src.timed !== false) bar.replaceChildren(h('div.track.big', null, h('div.in', null, marks, head)), h('div.ends.num', null, h('span', null, '0:00'), h('span.row', { style: 'gap:14px' }, Object.entries(CLASS).map(([k, x]) => h('span.tag', { class: k, tip: t(x[1]) }, t(x[0])))), h('span', null, clock(dur))));
    strip.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === v.key));
  };
  if (f.project && vids.length > 1) strip.append(...vids.map((v) => h('button', { 'data-v': v.key, tip: v.source.title, onclick: () => now !== v && load(v) }, v.source.thumb ? h('img', { src: v.source.thumb.replace('hqdefault', 'mqdefault'), alt: '' }) : icon('video'), h('b.num', null, nth(v.key)))));
  if (frame) {
    frame.onload = () => send({ event: 'listening', id: 1, channel: 'widget' });
    player = { frame, seek: (s, key) => { const v = vids.find((x) => x.key === key) || now; if (v.source.kind !== 'youtube') return window.open(v.source.url); if (v !== now) load(v, s); else { send({ event: 'command', func: 'seekTo', args: [s, true] }); send({ event: 'command', func: 'playVideo', args: [] }); } },
      time: (s) => { head.style.left = `${Math.min(100, (s / dur) * 100)}%`; head.style.opacity = s > 0 ? 1 : 0; let at = null; for (const m of marks) if (m.step.t <= s + 0.5 && (!at || m.step.t >= at.step.t)) at = m; marks.forEach((m) => m.classList.toggle('on', m === at)); document.querySelectorAll('.step').forEach((e) => e.classList.toggle('live', s > 0 && at && Number(e.dataset.i) === at.at)); } };
  }
  if (vids[0]) load(vids[0]);
  return [frame, vids.length > 1 && strip, bar].filter(Boolean);
}
// A picture that cannot load leaves its empty frame, not a broken icon.
document.addEventListener('error', (e) => { if (e.target.tagName === 'IMG') e.target.style.visibility = 'hidden'; }, true);
addEventListener('message', (e) => {
  if (!player || e.source !== player.frame.contentWindow || e.origin !== 'https://www.youtube-nocookie.com') return;
  try { const d = JSON.parse(e.data), s = d.info?.currentTime; if (typeof s === 'number') player.time(s); } catch { /* not ours */ }
});
const srcOf = (v) => (current?.cites && v ? current.cites[v] : current?.source);
const seek = (s, v) => { $('.forge')?.classList.remove('novideo'); if (player) player.seek(s, v); else if (srcOf(v)?.url) window.open(momentUrl(srcOf(v), s)); };
const openStep = (i) => { const el = document.querySelector(`.step[data-i="${i}"]`); el?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
const timeBtn = (s, v) => (srcOf(v)?.timed === false ? null : h('button.time', { tip: [v && srcOf(v)?.title, t('Play from {x}', { x: clock(s) })].filter(Boolean).join('. '), onclick: () => seek(s, v) }, icon('play'), clock(s), nth(v) && h('span.vn', null, `V${nth(v)}`)));

function ring(n) {
  const box = h('div.ring', { tip: t('Quality score out of 100') }), C = 2 * Math.PI * 41;
  box.innerHTML = `<svg viewBox="0 0 92 92" aria-hidden="true"><circle cx="46" cy="46" r="41"/><circle class="v" cx="46" cy="46" r="41" stroke-dasharray="${C}" stroke-dashoffset="${C}"/></svg>`;
  const num = h('strong.num'); setTimeout(() => { box.querySelector('.v').style.strokeDashoffset = C * (1 - n / 100); count(num, n); }, 60);
  box.append(num); return box;
}
function scoreBox(f) {
  const r = f.review; if (!r) return h('p.hint', { style: 'margin-top:16px' }, t('AI can make mistakes. Check important steps against the video.'));
  return h('div', null, h('div.score', null, ring(r.overall), h('div.bars', null, [['clarity', 'Clarity'], ['specificity', 'Specificity'], ['safety', 'Safety'], ['testability', 'Testability']].map(([k, l]) => h('div.num', null, h('span', null, t(l)), h('u', null, h('i', { style: `width:${r[k]}%` })), h('span', null, r[k]))))),
    r.issues.length > 0 && h('details', null, h('summary', null, t('Suggestions ({n})', { n: r.issues.length })), h('ul.issues', null, r.issues.map((x) => h('li', null, h('b', null, x.step ? t('Step {n}', { n: x.step }) : t('Whole skill')), h('div', null, x.problem), h('div.mute', null, x.fix)))), h('button.btn', { style: 'margin-top:10px', onclick: (e) => improve(e.currentTarget) }, icon('ai'), h('span', null, t('Apply suggestions')))),
    h('p.hint', null, t('AI can make mistakes. Check important steps against the video.')));
}

function improve(btn) {
  const id = current.id, run = () => { btn.lastChild.textContent = t('Applying, about a minute'); doing(btn, async () => { try { const f = await api(`/forges/${id}/improve`, { method: 'POST' }); toast(t('Suggestions applied')); if (S.id === id && S.page === 'forge') { S.full = f; page(draw); } } finally { btn.lastChild.textContent = t('Apply suggestions'); } }); };
  if (current.edited.length) confirmBox(t('Rewrite edited files?'), t('Changing the steps will rewrite the files you edited by hand ({x}).', { x: current.edited.join(', ') }), t('Rewrite files'), run); else run();
}
async function saveSteps(steps, box, extra = {}) {
  const run = async () => { try { current = await api(`/forges/${current.id}`, { method: 'PATCH', body: { ...extra, steps } }); S.forges.set(current.id, { ...S.forges.get(current.id), title: current.title, steps: current.steps }); paintForge(box); toast(t('Saved')); } catch (e) { fail(e); } };
  if (current.edited.length) confirmBox(t('Rewrite edited files?'), t('Changing the steps will rewrite the files you edited by hand ({x}).', { x: current.edited.join(', ') }), t('Rewrite files'), run); else await run();
}
function editInfo(box) {
  const w = current.workflow, name = h('input.field', { id: 'nm', value: w.title }), desc = h('textarea.field', { id: 'ds', rows: 6, value: w.description });
  dialog((close) => [h('h2', null, t('Edit name and description')), h('div.opts', { style: 'margin-bottom:18px' }, h('div', null, h('label', { htmlFor: 'nm' }, t('Name')), name), h('div', null, h('label', { htmlFor: 'ds' }, t('When agents should use it')), desc)), h('div.acts', null, h('button.btn', { onclick: close }, t('Cancel')), h('button.btn.main', { onclick: () => { close(); saveSteps(w.steps, box, { title: name.value, description: desc.value }); } }, t('Save changes')))]);
}

function mapTab() {
  const wrap = h('div.canvas'), side = h('aside.panel', { hidden: true });
  let editing = false;
  const push = async (steps, layout) => {
    const run = async () => {
      try { const f = await api(`/forges/${current.id}`, { method: 'PATCH', body: { steps, layout, map: true } }); current = f; S.forges.set(f.id, { ...S.forges.get(f.id), title: f.title, steps: f.steps }); map.layout = f.layout && Object.keys(f.layout).length ? f.layout : null; map.set(f.workflow.steps); if (map.want) { const id = map.want; map.want = null; editing = true; map.select(id); } }
      catch (e) { fail(e); map.set(current.workflow.steps); }
    };
    if (current.edited.length) confirmBox(t('Rewrite edited files?'), t('Changing the steps will rewrite the files you edited by hand ({x}).', { x: current.edited.join(', ') }), t('Rewrite files'), run); else await run();
  };
  const show = (i) => {
    const s = current.workflow.steps[i], was = editing; editing = false; if (!s) { if (!side.hidden) animate(side, [{}, { opacity: 0, translate: '16px 0' }], { duration: 140, easing: 'ease-in' }).finished.then(() => { if (!map.sel) side.hidden = true; }); return; } const opened = side.hidden; side.hidden = false; if (!opened) requestAnimationFrame(() => [...side.children].forEach((c, n) => animate(c, [{ opacity: 0, translate: '0 6px' }, { opacity: 1, translate: '0 0' }], { duration: 260, delay: n * 22, easing: EASE, fill: 'backwards' })));
    const steps = current.workflow.steps, close = h('button.btn.bare.sq', { tip: t('Close'), onclick: () => map.select(null) }, icon('x'));
    if (was) { side.replaceChildren(h('div.row', null, h('h3.grow', null, t('Step {n}', { n: i + 1 })), close), stepForm(s, (d) => push(steps.map((x, n) => (n === i ? d : x))).then(() => show(i)), () => show(i))); side.querySelector('input').select(); return; }
    side.replaceChildren(...[h('div.row', null, h('span.tag', { class: s.class }, t(CLASS[s.class][0])), h('span.grow'), timeBtn(s.t, s.v), close), h('h2', null, `${i + 1}. ${s.title}`), s.checkpoint !== 'none' && h('p.stopline', null, icon('hand'), t('Stops for: {x}', { x: t(STOP[s.checkpoint]).toLowerCase() })), stepBody(s),
      h('div.row', { style: 'margin-top:18px' }, h('button.btn', { onclick: () => { editing = true; show(i); } }, icon('edit'), t('Edit')), steps.length > 1 && h('button.btn.bare', { onclick: () => { map.past.push(structuredClone(steps)); saveQuiet(steps.filter((_, n) => n !== i)); } }, icon('trash'), t('Delete')))].filter(Boolean));
    side.scrollTop = 0;
  };
  // Deleting joins the neighbours again, so it goes through the list rules instead of the map ones.
  const saveQuiet = async (steps) => { try { current = await api(`/forges/${current.id}`, { method: 'PATCH', body: { steps } }); S.forges.set(current.id, { ...S.forges.get(current.id), steps: current.steps }); map.select(null); map.set(current.workflow.steps); toast(t('Deleted'), { action: [t('Undo'), () => map.undo()] }); } catch (e) { fail(e); } };
  const map = new FlowMap(deps(), { steps: current.workflow.steps, source: current.source, tools: current.workflow.tools, layout: current.layout && Object.keys(current.layout).length ? current.layout : null, onselect: show, onchange: push, onlayout: (layout) => api(`/forges/${current.id}`, { method: 'PATCH', body: { layout } }).then((f) => { current.layout = f.layout; }).catch(fail) });
  if (player || current.source.kind === 'youtube' || current.project) { map.seek = seek; map.dock.lastChild.append(h('button.btn.sq', { tip: t('Show or hide the video'), onclick: () => document.querySelector('.forge').classList.toggle('novideo') }, icon('video'))); }
  S.map = map; wrap.append(map.el, side); return wrap;
}
const stepBody = (s) => h('div.body', null, s.why && h('p.mute', null, s.why), s.instructions.length > 0 && h('ul', null, s.instructions.map((x) => h('li', null, x))), s.code.filter((c) => c.content.trim()).map((c) => h('div.snip', null, h('pre', null, c.content), h('button.btn', { tip: t('Copy'), onclick: (e) => copyTo(e.currentTarget, c.content) }, icon('copy')))),
  s.decision && h('p', null, h('b', null, `${t('If it branches')}: `), s.decision), s.expected && h('p', null, h('b', null, `${t('Expected')}: `), s.expected));
function stepForm(s, onsave, oncancel) {
  const d = structuredClone(s), field = (label, el) => h('div', null, h('span.lab', null, label), el);
  const area = (value, on, rows = 3, mono) => h('textarea.field', { rows, value, style: mono ? 'font:12.5px/1.6 var(--mono)' : '', oninput: (e) => on(e.target.value) });
  return h('div.form', null,
    field(t('Title'), h('input.field', { value: d.title, oninput: (e) => { d.title = e.target.value; } })),
    h('div.two', null, field(t('Who does it'), pick({ box: true, label: t('Who does it'), options: Object.entries(CLASS).map(([k, v]) => [k, t(v[0]), t(v[1])]), value: d.class, onpick: (v) => { d.class = v; } })), field(t('Checkpoint'), pick({ box: true, label: t('Checkpoint'), options: Object.entries(STOP).map(([k, v]) => [k, t(v)]), value: d.checkpoint, onpick: (v) => { d.checkpoint = v; } }))),
    field(t('Instructions, one per line'), area(d.instructions.join('\n'), (v) => { d.instructions = v.split('\n').filter((x) => x.trim()); }, Math.max(3, d.instructions.length + 1))),
    field(t('Commands or code'), area(d.code.map((c) => c.content).join('\n\n'), (v) => { d.code = v.trim() ? [{ language: d.code[0]?.language || '', content: v }] : []; }, 3, true)),
    field(t('If it branches'), area(d.decision, (v) => { d.decision = v; }, 2)), field(t('Expected'), area(d.expected, (v) => { d.expected = v; }, 2)),
    h('div.acts', null, h('button.btn.main', { onclick: () => onsave(d) }, t('Save step')), h('button.btn', { onclick: oncancel }, t('Cancel'))));
}

function stepsTab(box) {
  let steps = current.workflow.steps; const list = h('div');
  const change = (i, patch) => saveSteps(steps.map((s, n) => (n === i ? { ...s, ...patch } : s)), box);
  const view = (s, i) => {
    const el = h('article.step', { class: s.class, 'data-i': i, 'data-key': s.id }), more = h('button.btn.bare.sq.edit', { tip: t('More'), onclick: () => menu(more, [{ icon: 'edit', label: t('Edit step'), run: () => { const x = form(s, i); el.replaceWith(x); slide(x); x.querySelector('input').focus(); } }, i > 0 && { icon: 'up', label: t('Move up'), run: () => move(i, -1) }, i < steps.length - 1 && { icon: 'down', label: t('Move down'), run: () => move(i, 1) }, steps.length > 1 && { icon: 'trash', label: t('Delete step'), run: () => saveSteps(steps.filter((_, n) => n !== i), box) }].filter(Boolean)) }, icon('dots'));
    el.append(h('span.n.num', null, i + 1), h('div', null,
      h('div.row', { style: 'align-items:flex-start' }, h('h3.grow', null, h('button', { 'aria-expanded': !S.short, onclick: (e) => { const b = el.querySelector('.body'); morph(el, () => { b.hidden = !b.hidden; }); e.currentTarget.setAttribute('aria-expanded', !b.hidden); if (!b.hidden) slide(b); }, tip: t('Open or close') }, s.title)), more),
      h('div.meta', null, timeBtn(s.t, s.v), !s.verified && current.source.timed !== false && h('span.mute', { style: 'font-size:13px', tip: t('The exact words were not found in the transcript, so check this moment.') }, t('moment not confirmed')), (() => { const b = h('button.tag', { class: s.class, tip: t(CLASS[s.class][1]), onclick: () => menu(b, Object.entries(CLASS).map(([k, v]) => ({ on: k === s.class, label: t(v[0]), sub: t(v[1]), run: () => k !== s.class && change(i, { class: k }) }))) }, t(CLASS[s.class][0])); return b; })(), s.checkpoint !== 'none' && h('span.stopline', null, icon('hand'), t('Stops for: {x}', { x: t(STOP[s.checkpoint]).toLowerCase() })), s.risky && h('span.stopline', null, icon('warn'), t('Contains a risky command'))),
      Object.assign(stepBody(s), { hidden: !!S.short })));
    return el;
  };
  const move = async (i, by) => { const a = [...steps]; [a[i], a[i + by]] = [a[i + by], a[i]]; if (current.edited.length) return saveSteps(a, box); try { current = await api(`/forges/${current.id}`, { method: 'PATCH', body: { steps: a } }); S.forges.set(current.id, { ...S.forges.get(current.id), steps: current.steps }); steps = current.workflow.steps; flip(list, () => fill()); } catch (e) { fail(e); } };
  const form = (s, i, fresh) => h('article.step', { class: s.class }, h('span.n', null, i + 1), stepForm(s, (d) => saveSteps(fresh ? [...steps, d] : steps.map((x, n) => (n === i ? d : x)), box), () => fill()));
  const fill = () => { const add = h('button.btn.bare', { style: 'margin-top:12px', onclick: () => { add.replaceWith(form({ title: t('New step'), class: 'human', checkpoint: 'none', why: '', instructions: [], code: [], expected: '', decision: '', quote: '', t: steps.at(-1)?.t || 0, verified: true, next: [] }, steps.length, true)); } }, icon('plus'), t('Add a step')); 
    const has = (k) => steps.filter((x) => (k === 'stop' ? x.checkpoint !== 'none' : x.class === k)).length;
    if (S.only && !has(S.only)) S.only = null;
    const chip = (k, label) => (k && !has(k) ? null : h('button.chip', { class: `${k || ''}${(S.only || null) === k ? ' on' : ''}`, 'aria-pressed': (S.only || null) === k, onclick: () => { S.only = k; flip(list, fill); } }, k && k !== 'stop' && h('i'), k === 'stop' && icon('hand'), label, h('span.num', { style: 'opacity:.65' }, k ? has(k) : steps.length)));
    list.replaceChildren(h('div.filters', { 'data-key': 'filters' }, chip(null, t('All')), Object.entries(CLASS).map(([k, v]) => chip(k, t(v[0]))), chip('stop', t('Checkpoints')), h('span.grow'), h('button.pick', { onclick: () => { S.short = !S.short; flip(list, fill); } }, S.short ? t('Show details') : t('Titles only'))), ...steps.map((x, i) => [x, i]).filter(([x]) => !S.only || (S.only === 'stop' ? x.checkpoint !== 'none' : x.class === S.only)).map(([x, i]) => view(x, i)), add); };
  fill(); return list;
}

function filesTab(box) {
  S.file ||= 'SKILL.md'; const wrap = h('div.files');
  const paint = (editing) => {
    const name = S.file, text = current.files[name], area = editing && h('textarea', { value: text, spellcheck: false, 'aria-label': name });
    const saveBtn = editing && h('button.btn.main', { onclick: () => doing(saveBtn, async () => { current = await api(`/forges/${current.id}/files/${name}`, { method: 'PUT', body: { content: area.value } }); toast(t('Saved')); paint(); }) }, t('Save'));
    wrap.replaceChildren(h('nav', null, Object.entries(FILES).map(([k, v]) => h('button', { class: k === name ? 'on' : '', 'data-file': k, onclick: () => { const names = Object.keys(FILES), dir = Math.sign(names.indexOf(k) - names.indexOf(S.file)); if (!dir) return; S.file = k; paint(); slide(wrap.querySelector('.code').lastChild, 0); } }, h('b', null, k), h('small', null, current.edited.includes(k) ? t('edited by hand') : t(v))))),
      h('div.code', null, h('header', null, h('span.grow.cut', null, `${current.name}/${name === 'transcript.md' ? 'references/' : ''}${name}`), editing ? [h('button.btn.bare', { onclick: () => paint() }, t('Cancel')), saveBtn] : [name.endsWith('.md') && h('button.btn.bare', { onclick: () => { S.raw = !S.raw; paint(); } }, S.raw ? t('Preview') : t('Source')), h('button.btn.bare', { onclick: () => paint(true) }, icon('edit'), t('Edit')), h('button.btn.bare', { onclick: (e) => copyTo(e.currentTarget, text) }, icon('copy'), t('Copy')), h('button.btn.bare', { tip: t('Download'), onclick: () => save(`/api/forges/${current.id}/files/${name}`) }, icon('load'))]), editing ? area : name.endsWith('.md') && !S.raw ? md(text) : h('pre', { tabIndex: 0 }, text)));
    area?.focus();
  };
  paint(); return wrap;
}

const inline = (text) => text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\)|(?<![\w])_[^_]+_(?![\w]))/).map((p) => {
  const l = p.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/), mo = l && l[2].match(/youtu\.be\/([\w-]{11})\?t=(\d+)$/), key = mo && (current.cites ? Object.keys(current.cites).find((k) => current.cites[k].id === mo[1]) : current.source.id === mo[1] ? 'own' : null), at = key ? Number(mo[2]) : null;
  if (l) return at != null ? h('button.time', { onclick: () => seek(at, key === 'own' ? undefined : key) }, icon('play'), l[1]) : /^https?:/.test(l[2]) ? h('a', { href: l[2], target: '_blank', rel: 'noopener' }, l[1]) : l[1];
  return /^\*\*/.test(p) ? h('b', null, inline(p.slice(2, -2))) : /^`/.test(p) ? h('code', null, p.slice(1, -1)) : /^_.+_$/.test(p) ? h('i', null, p.slice(1, -1)) : p;
});
/** Enough Markdown for the files SkillTube writes. Builds nodes, never HTML from text. */
function md(text) {
  const out = h('div.md', { tabIndex: 0 }), ls = text.split('\n'); let i = 0;
  if (ls[0] === '---') { const end = ls.indexOf('---', 1); if (end > 0) { out.append(h('div.fm', null, ls.slice(1, end).filter((l) => /^(name|description):/.test(l)).map((l) => { let v = l.slice(l.indexOf(':') + 1).trim(); try { v = JSON.parse(v); } catch { /* plain */ } return h('div', null, h('b', null, `${l.split(':')[0]}: `), v); }))); i = end + 1; } }
  const take = (re) => { const a = []; while (i < ls.length && re.test(ls[i])) a.push(ls[i++]); return a; };
  while (i < ls.length) {
    const l = ls[i], f = l.match(/^(`{3,})/), hd = l.match(/^(#{1,3}) (.*)/);
    if (!l.trim()) i++;
    else if (f) { const a = []; i++; while (i < ls.length && !ls[i].startsWith(f[1])) a.push(ls[i++]); i++; const c = a.join('\n'); out.append(h('div.snip', null, h('pre', null, c), h('button.btn', { tip: t('Copy'), onclick: (e) => copyTo(e.currentTarget, c) }, icon('copy')))); }
    else if (hd) { out.append(h(`h${hd[1].length}`, null, inline(hd[2]))); i++; }
    else if (/^> /.test(l)) out.append(h('blockquote', null, inline(take(/^> ?/).map((x) => x.slice(2)).join(' '))));
    else if (/^- /.test(l)) out.append(h('ul', null, take(/^- /).map((x) => h('li', null, inline(x.slice(2).replace(/^\[ \] /, ''))))));
    else if (/^\d+\. /.test(l)) out.append(h('ol', null, take(/^\d+\. /).map((x) => h('li', null, inline(x.replace(/^\d+\. /, ''))))));
    else if (/^\|/.test(l)) { const rows = take(/^\|/).filter((x) => !/^\|[-| ]+\|$/.test(x)).map((x) => x.slice(1, -1).split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'))); out.append(h('table', null, rows.map((r, n) => h('tr', null, r.map((c) => h(n ? 'td' : 'th', null, inline(c))))))); }
    else out.append(h('p', null, inline(take(/^(?![#>|-]|```|\d+\. )\S/).join(' ') || ls[i++])));
  }
  return out;
}
function rich(text, cites) {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[\d+\])/).map((p) => { const n = p.match(/^\[(\d+)\]$/)?.[1]; if (n && cites[n - 1]) return h('button.time', { style: 'font-size:12px;vertical-align:super', onclick: () => seek(cites[n - 1].t, cites[n - 1].v) }, n); return /^\*\*/.test(p) ? h('b', null, p.slice(2, -2)) : /^`/.test(p) ? h('code', { style: 'font:.92em var(--mono)' }, p.slice(1, -1)) : p; });
}
function askTab() {
  const list = h('div'), one = (e) => h('div.qa', null, h('h3', null, e.q), h('div.a', null, rich(e.a, e.citations)), h('div.cites', null, e.citations.map((c, i) => h('button.num', { tip: c.quote, onclick: () => seek(c.t, c.v) }, `${i + 1}  ${clock(c.t)}${nth(c.v) ? `  V${nth(c.v)}` : ''}`))));
  const inp = h('input', { placeholder: t('Ask anything about this video'), 'aria-label': t('Ask anything about this video'), onkeydown: (e) => { if (e.key === 'Enter' && !btn.disabled) send(); } }), btn = h('button.btn.main', { style: 'height:40px', onclick: () => send() }, t('Ask'));
  const send = () => { const q = inp.value.trim(), f = current; if (!q) return; const wait = h('div.qa', null, h('h3', null, q), h('p.mute.think', null, t('Looking through the video'), h('i'), h('i'), h('i'))); list.append(wait); inp.value = ''; wait.scrollIntoView({ block: 'end' }); doing(btn, async () => { try { const e = await api(`/forges/${f.id}/ask`, { method: 'POST', body: { question: q } }); f.chat = [...(f.chat || []), e]; const x = one(e); wait.replaceWith(x); slide(x.querySelector('.a')); slide(x.querySelector('.cites')); } catch (e) { wait.remove(); inp.value = q; throw e; } }); };
  list.append(...(current.chat || []).map(one)); if (!current.chat?.length) list.append(h('p.hint', { style: 'padding:16px 0' }, t('Answers come only from what was said, with links to the moment.')));
  return h('div', null, list, h('div.askbar', null, h('div.paste', null, inp, btn)));
}
function transcriptTab() {
  const list = h('div'), f = current; let cues = [];
  const group = (cs) => { const out = []; for (const c of cs) { const l = out.at(-1); if (l && c.t - l.t < 25) l.text += ` ${c.text}`; else out.push({ t: c.t, text: c.text }); } return out; };
  const fill = (q = '') => { const n = q.trim().toLowerCase(); list.replaceChildren(...group(cues).filter((c) => c.text.toLowerCase().includes(n)).slice(0, 1500).map((c) => { let parts = [c.text]; if (n) { const i = c.text.toLowerCase().indexOf(n); parts = [c.text.slice(0, i), h('mark', null, c.text.slice(i, i + n.length)), c.text.slice(i + n.length)]; } return h('div.ts', null, timeBtn(c.t, key) || h('span'), h('p', null, parts)); })); if (!list.children.length && cues.length) list.append(h('p.hint', null, t('Nothing matches.'))); };
  const vids = f.project?.videos.filter((v) => v.status === 'ready') || []; let key = vids[0]?.key;
  const load = () => api(`/forges/${f.id}/transcript${key ? `?v=${key}` : ''}`).then((r) => { cues = r.cues; fill(q.value); slide(list); }).catch(fail); load();
  const q = h('input.field', { style: 'margin:16px 0 8px', placeholder: t('Search what was said'), 'aria-label': t('Search what was said'), oninput: (e) => fill(e.target.value) });
  return h('div', null, vids.length > 1 && h('div', { style: 'margin-top:16px;margin-bottom:-6px' }, pick({ box: true, label: t('Videos'), options: vids.map((v) => [v.key, `${nth(v.key)}. ${v.source.title}`, v.source.channel]), value: key, onpick: (v) => { key = v; load(); } })), q, list);
}

function installBox(f) {
  const send = async (body, close) => {
    try { const r = await api(`/forges/${f.id}/install`, { method: 'POST', body }); close?.(); toast(t('Installed in {x}', { x: r.path.replace(/^\/Users\/[^/]+/, '~') }), { action: [t('Show'), () => api('/reveal', { method: 'POST', body: { path: r.path } })] }); }
    catch (e) { if (e.code === 'exists') { close?.(); confirmBox(t('Replace the installed skill?'), current.name, t('Replace'), () => send({ ...body, replace: true })); } else fail(e); }
  };
  const folder = async (layout, close) => { try { const { path } = await api('/pick/folder', { method: 'POST' }); if (path) await send({ folder: path, layout }, close); } catch (e) { fail(e); } };
  dialog((close) => [h('h2', null, t('Install this skill')), h('p', null, t('It will be ready the next time you open the agent.')),
    Object.entries(S.settings.targets).map(([k, label]) => h('button.place', { onclick: () => send({ target: k }, close) }, h('span.grow', null, h('h3', null, label), h('span.mute', null, t('All your projects'))), icon('install'))),
    h('button.place', { onclick: (e) => menu(e.currentTarget, [['claude', '.claude/skills'], ['agents', '.agents/skills'], ['github', '.github/skills']].map(([k, l]) => ({ label: l, icon: 'folder', run: () => folder(k, close) }))) }, h('span.grow', null, h('h3', null, t('In one project')), h('span.mute', null, t('Choose the project folder'))), icon('folder'))]);
}

// ---------- connect ----------
function connectPage() {
  const box = h('div.col.top');
  api('/connection').then((c) => {
    const cmd = (text) => h('div.code', { style: 'margin-top:8px' }, h('header', null, h('span.grow'), h('button.btn.bare', { onclick: (e) => copyTo(e.currentTarget, text) }, icon('copy'), t('Copy'))), h('pre', { style: 'min-height:0' }, text));
    const agent = (k, label, text) => text && h('section.set', null, h('div.line', null, h('div', null, h('h2', null, label), !c.installed[k] && h('p.mute', null, t('Not installed on this computer'))), c.installed[k] && h('button.btn.main', { onclick: (e) => doing(e.currentTarget, async () => { await api(`/connection/${k}`, { method: 'POST' }); toast(t('Connected. Restart {x} to use it.', { x: label })); }) }, t('Connect'))), h('details', null, h('summary', { style: 'margin-top:0' }, t('Or run this in Terminal')), cmd(text)));
    box.append(h('h1', null, t('Connect agents')), h('p.lead', { style: 'margin-bottom:12px' }, t('Let your agents find videos, make skills and read them without leaving the chat. SkillTube has to be open, and it opens by itself when an agent on this Mac needs it through the desktop setup.')),
      agent('claude', 'Claude Code', c.claude), agent('codex', 'Codex', c.codex),
      h('section.set', null, h('h2', null, t('Claude Desktop, Cursor and other apps')), h('p.mute', null, t('Add this to the MCP settings file of the app.')), cmd(c.json)),
      h('section.set', null, h('h2', null, t('What agents can do')), h('div.tools', null, [['find_videos', 'Search YouTube for tutorials'], ['forge_video', 'Turn a video into a skill'], ['create_project', 'Combine several videos into one skill'], ['add_videos', 'Add more videos to a project'], ['get_forge', 'Check progress and read the SKILL.md'], ['get_file', 'Read any of the five files'], ['list_forges', 'Look through your library'], ['get_transcript', 'Read captions, without using AI'], ['ask_video', 'Get answers with the moment they came from']].map(([a, b]) => h('div', null, h('code', null, a), h('span.mute', null, t(b)))))),
      h('section.set', null, h('h2', null, t('The same actions are available as a local web API')), h('p.mute', null, t('This key gives access to your library on this computer. Do not share it.')), cmd(`curl ${c.url.replace('/mcp', '/api/forges')} \\\n  -H "Authorization: Bearer ${c.token}" \\\n  -d '{"url":"https://www.youtube.com/watch?v=..."}'`)));
  }).catch(fail);
  return box;
}

// ---------- settings ----------
function settingsPage() {
  const brain = h('div'), S0 = () => S.settings, put = (body, undo) => patchSettings(body).catch((e) => { undo?.(); fail(e); });
  const state = (x) => (x.ready ? t('Ready') : x.type === 'cli' ? t('Not installed') : x.type === 'key' ? t('Needs a key') : t('Needs a model'));
  const conf = (o) => patchSettings({ configure: { provider: S0().provider, ...o } });
  const paint = () => {
    const s = S0(), p = s.providers[s.provider], models = () => { const b = h('button.btn', { onclick: () => doing(b, async () => { const { models: m } = await api(`/models/${s.provider}`); menu(b, m.map((x) => ({ label: x, on: x === p.model, run: () => conf({ model: x }).then(paint).catch(fail) }))); }) }, p.model || t('Load models')); return b; };
    brain.replaceChildren(...[p.type === 'cli' && p.models.length > 0 && h('div.line', null, t('Model'), pick({ box: true, label: t('Model'), options: p.models.map((m) => [m, m[0].toUpperCase() + m.slice(1)]), value: p.model, onpick: (v) => conf({ model: v }).catch(fail) })),
      p.type === 'cli' && !p.models.length && h('div.line', null, t('Model'), h('input.field', { style: 'width:240px', placeholder: t('Default model'), 'aria-label': t('Model'), value: p.model, onchange: (e) => conf({ model: e.target.value }).then(() => toast(t('Saved'))).catch(fail) })),
      p.type === 'local' && h('div.line', null, t('Address'), h('input.field', { style: 'width:320px', 'aria-label': t('Address'), value: p.base, onchange: (e) => conf({ base: e.target.value }).then(paint).catch(fail) })),
      p.type === 'key' && h('div.line', null, t('API key'), h('input.field', { type: 'password', autocomplete: 'off', style: 'width:320px', 'aria-label': t('API key'), placeholder: p.hasKey ? t('Saved. Paste a new one to replace it') : t('Paste your key'), onchange: (e) => e.target.value && conf({ key: e.target.value }).then(() => { toast(t('Saved')); morph(brain, paint); names(); }).catch(fail) })),
      p.type !== 'cli' && (p.hasKey || p.type === 'local') && h('div.line', null, t('Model'), models())].filter(Boolean));
  };
  const all = Object.entries(S0().providers).map(([k, x]) => h('button', { 'data-k': k, onclick: () => { if (k === S0().provider) return; put({ provider: k }).then(() => { names(); morph(brain, paint); slide(brain); }); } }, h('span.grow', null, x.label, h('small')), h('span.seal', null, icon('check'))));
  const names = () => all.forEach((b) => { const x = S0().providers[b.dataset.k], on = b.dataset.k === S0().provider; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.querySelector('small').textContent = state(x); b.querySelector('small').className = x.ready ? 'ready' : ''; });
  names(); paint();
  return h('div.col.top', null, h('h1', { style: 'margin-bottom:8px' }, t('Settings')),
    h('section.set', null, h('h2', null, t('AI that does the work')), h('p.mute', null, t('Plans use the account already signed in on this computer. Keys are saved on this computer only.')), h('div.brains', null, all), brain),
    h('section.set', null, h('h2', null, t('How skills are made')),
      h('div.line', null, h('div', null, h('h3', null, t('Review every skill')), h('p.mute', { style: 'max-width:54ch' }, t('A second pass scores the draft and sends it back when something is missing. Takes a little longer.'))), switcher(S0().review, t('Review every skill'), (v, undo) => put({ review: v }, undo))),
      h('div.line', null, h('h3', null, t('Write the files in')), pick({ box: true, label: t('Write the files in'), options: LANGS(), value: S0().language, onpick: (v) => put({ language: v }) }))),
    h('section.set', null, h('h2', null, t('Appearance')), h('div.line', null, h('h3', null, t('Language of the app')), seg([['en', 'English'], ['es', 'Español']], S0().ui, (v) => setTimeout(() => api('/settings', { method: 'PATCH', body: { ui: v } }).then((x) => { S.settings = x; page(() => { look(); draw(); }); }).catch(fail), 180))),
      h('div.line', null, h('h3', null, t('Theme')), seg([['dark', t('Dark')], ['light', t('Light')], ['system', t('Same as system')]], S0().theme, (v, e) => { const { clientX: x, clientY: y } = e; api('/settings', { method: 'PATCH', body: { theme: v } }).then((n) => { S.settings = n; reveal(x || innerWidth / 2, y || innerHeight / 2, look); }).catch(fail); }))),
    h('section.set', null, h('h2', null, t('Your data')), h('div.line', null, h('p.mute', null, t('Everything is saved in one folder on this computer.')), h('button.btn', { onclick: () => api('/reveal', { method: 'POST', body: { path: S0().dataDir } }).catch(fail) }, icon('folder'), t('Open folder')))));
}

// ---------- keyboard ----------
addEventListener('keydown', (e) => {
  if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return;
  const act = { n: () => { S.draft = { mode: 'link' }; go('new'); }, ',': () => go('settings'), f: () => $('.find input')?.select() }[e.key];
  if (act) { e.preventDefault(); act(); }
});
// Pasting a video link anywhere starts a new skill.
addEventListener('paste', (e) => {
  if (e.target.closest?.('input,textarea') || $('.veil')) return;
  const text = e.clipboardData.getData('text').trim();
  if (/^https?:\/\/(www\.|m\.)?(youtube\.com|youtu\.be|instagram\.com)\//.test(text)) { S.draft = { mode: 'link', url: text }; go('new'); }
});
// ---------- drop files ----------
let shade = null;
addEventListener('dragover', (e) => { if (![...e.dataTransfer.types].includes('Files')) return; e.preventDefault(); shade ||= document.body.appendChild(h('div.drop', null, t('Drop the file to use it'))); });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) { shade?.remove(); shade = null; } });
addEventListener('drop', async (e) => {
  e.preventDefault(); shade?.remove(); shade = null;
  const file = e.dataTransfer.files[0]; if (!file) return;
  if (!/\.(srt|vtt|txt|md)$/i.test(file.name) || file.size > 5e6) return toast(t('Paste a transcript, or drop an .srt, .vtt or .txt file here'), { bad: true });
  S.draft = { mode: 'text', text: await file.text(), title: file.name.replace(/\.\w+$/, '') }; go('new');
});

// ---------- live updates ----------
function listen() {
  const es = new EventSource('/api/events');
  es.onopen = async () => { try { const { forges } = await api('/forges'), before = JSON.stringify(S.forges.get(S.id)?.status); S.update = await api('/update'); shell?.mark(); S.forges = new Map(forges.map((f) => [f.id, f])); S.fillLib?.(); S.paintRun?.(); S.paintVideos?.(); if (S.page === 'forge' && JSON.stringify(S.forges.get(S.id)?.status) !== before) draw(); } catch { /* retried on next open */ } };
  es.onmessage = (m) => {
    const e = JSON.parse(m.data);
    if (e.type === 'removed') { S.forges.delete(e.id); S.fillLib?.(); }
    if (e.type === 'update') { const was = S.update?.status; S.update = e.update; shell?.mark(); S.paintUpdate?.(); if (e.update.status === 'available' && was !== 'available' && was !== 'downloading' && S.page !== 'about') toast(t('Version {x} is available', { x: e.update.latest }), { icon: 'load', action: [t('See it'), () => go('about')] }); return; }
    if (e.type === 'progress') { S.live[e.id] = { ...S.live[e.id], ...e }; if (S.page === 'forge' && S.id === e.id) S.paintRun?.(); }
    if (e.type === 'forge') {
      const was = S.forges.get(e.forge.id)?.status, f = e.forge; S.forges.set(f.id, f); S.fillLib?.();
      const here = S.page === 'forge' && S.id === f.id, making = ['queued', 'running'].includes(f.status), wasMaking = ['queued', 'running'].includes(was);
      if (here) {
        if (wasMaking && !making && (f.status === 'done' || f.project)) { const mine = trip; (f.title ? api(`/forges/${f.id}`) : Promise.resolve(null)).then((full) => { if (mine !== trip) return; page(() => { S.full = full; if (f.title && !f.error) S.tab = 'map'; draw(); }, { target: () => $('.canvas') }); if (f.error) toast(t(f.error.message), { bad: true }); }).catch(fail); }
        else if (making && !S.paintRun) page(draw); else { S.paintRun?.(); S.paintVideos?.(); }
      } else if (wasMaking && f.status === 'done' && !f.error) toast(f.title, { action: [t('Show'), () => go('forge', f.id)] });
    }
  };
}
window.skilltube = { go, state: S };
(async () => { S.settings = await api('/settings'); S.forges = new Map((await api('/forges')).forges.map((f) => [f.id, f])); look(); draw(); listen(); })().catch((e) => { $('#app').textContent = e.message; });
