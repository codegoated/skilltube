// Projects: gather many videos, see what each one gives, and turn all of them into one skill.
import { getLang, t } from '/i18n.js';
import { clock, h, icon } from '/dom.js';
import { api, doing, fail, menu, pick, toast } from '/controls.js';
import { flip, leave, morph } from '/motion.js';

const LINK = /(youtube\.com|youtu\.be|instagram\.com)\//i;
export const linksIn = (text) => [...new Set(String(text || '').split(/[\s,]+/).filter((x) => LINK.test(x)))];
const small = (url) => (url || '').replace('hqdefault', 'mqdefault');
const PENDING = ['queued', 'reading', 'studying'];
export const pending = (f) => f.project.videos.filter((v) => PENDING.includes(v.status)).length;

/** A field that takes links, playlists or words to search. onadd(urls) resolves when they are in. */
function adder({ onadd, taken, big }) {
  const out = h('div.found'), btn = h('button.btn.main', { class: big ? 'big' : '', disabled: true, onclick: () => go() }, t('Add'));
  const area = h('textarea', { rows: 1, spellcheck: false, placeholder: t('Paste video links or a playlist, or search YouTube'), 'aria-label': t('Paste video links or a playlist, or search YouTube') });
  const grow = () => { area.style.height = 'auto'; area.style.height = `${Math.min(150, area.scrollHeight)}px`; const l = linksIn(area.value); btn.disabled = !area.value.trim(); btn.textContent = l.length > 1 ? t('Add {n} videos', { n: l.length }) : l.length || !area.value.trim() ? t('Add') : t('Search'); };
  const clear = () => { area.value = ''; grow(); if (out.children.length) morph(out, () => out.replaceChildren()); };
  const add = async (urls) => { await onadd(urls); };
  const go = () => doing(btn, async () => {
    const l = linksIn(area.value); if (l.length) { await add(l); clear(); area.focus(); return; }
    const { videos } = await api(`/search?q=${encodeURIComponent(area.value.trim())}`);
    morph(out, () => out.replaceChildren(...(videos.length ? [h('div.row', null, h('span.hint.grow', { style: 'margin:0' }, t('Add as many as you like')), h('button.btn.bare', { onclick: clear }, icon('x'), t('Close results'))), ...videos.slice(0, 12).map((v, i) => {
      const plus = h('button.btn.sq', { tip: t('Add'), onclick: () => doing(plus, async () => { await add([v.url]); plus.replaceChildren(icon('check')); plus.classList.add('added'); plus.inert = true; }) }, icon('plus'));
      if (taken().has(v.url)) { plus.replaceChildren(icon('check')); plus.classList.add('added'); plus.inert = true; }
      return h('div.hit', { style: `--i:${i}` }, h('img', { src: v.thumb, alt: '', loading: 'lazy' }), h('div', null, h('h3', null, v.title), h('p.mute', null, [v.channel, v.length, v.views, v.published].filter(Boolean).join(', '))), plus);
    })] : [h('p.hint', null, t('Nothing matches.'))])));
  }).finally(grow);
  area.oninput = grow; area.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (!btn.disabled) go(); } };
  // Pasted links go straight in: nothing else to press.
  area.onpaste = () => setTimeout(() => { if (linksIn(area.value).length && linksIn(area.value).join('').length > area.value.replace(/\s/g, '').length * 0.9) go(); });
  return { el: h('div', null, h('div.paste', null, area, btn), out), area };
}

/** The "Project" side of the new page. */
export function newProject({ S, d, start, langs }) {
  d.videos ||= []; d.from ||= [];
  const list = h('div.vids'), name = h('input.field', { id: 'pn', value: d.title || '', placeholder: t('For example: Sell more with Instagram'), oninput: (e) => { d.title = e.target.value; ready(); } });
  const goal = h('input.field', { id: 'pg', value: d.focus || '', placeholder: t('For example: an agent that plans and writes my posts'), oninput: (e) => { d.focus = e.target.value; } });
  const btn = h('button.btn.main.big', { onclick: () => doing(btn, () => start({ name: d.title, goal: d.focus, urls: d.videos.map((v) => v.url), from: d.from.map((v) => v.id) })) }, icon('merge'), h('span', null, t('Create project')));
  const ready = () => { const n = d.videos.length + d.from.length; btn.disabled = !n || !d.title?.trim(); btn.lastChild.textContent = n > 1 ? t('Combine {n} videos', { n }) : t('Create project'); hint.textContent = n && !d.title?.trim() ? t('Give the project a name to continue.') : t('You can keep adding videos later.'); };
  const hint = h('span.hint', { style: 'margin:0' });
  const paint = () => {
    const all = [...d.videos.map((v) => ({ key: v.url, thumb: v.thumb, title: v.title, sub: [v.channel, v.duration && clock(v.duration)].filter(Boolean).join(', ') || (v.error ? t(v.error) : t('Reading the video')), bad: v.error, drop: () => { d.videos = d.videos.filter((x) => x !== v); } })), ...d.from.map((v) => ({ key: v.id, thumb: v.source.thumb, title: v.title, sub: t('From your library'), drop: () => { d.from = d.from.filter((x) => x !== v); } }))];
    flip(list, () => list.replaceChildren(...all.map((v, i) => card({ ...v, n: i + 1 }, () => { v.drop(); paint(); })))); ready();
  };
  const add = async (urls) => {
    for (const url of urls) {
      if (d.videos.some((v) => v.url === url)) continue; const v = { url, title: url }; d.videos.push(v);
      if (/\/playlist\?/.test(url)) { v.title = t('YouTube playlist'); v.channel = t('Up to 25 videos'); continue; }
      api(`/preview?url=${encodeURIComponent(url)}`).then((p) => Object.assign(v, { title: p.title, channel: p.channel, duration: p.duration, thumb: p.thumb })).catch((e) => { v.error = e.message; }).finally(() => list.isConnected && paint());
    }
    paint();
  };
  const own = [...S.forges.values()].filter((f) => f.status === 'done' && !f.project), field = adder({ onadd: add, taken: () => new Set(d.videos.map((v) => v.url)), big: true });
  const lib = own.length > 0 && h('button.btn', { onclick: () => menu(lib, own.filter((f) => !d.from.some((x) => x.id === f.id)).slice(0, 30).map((f) => ({ icon: 'plus', label: f.title, sub: f.source.title, run: () => { d.from.push(f); paint(); } }))) }, icon('stack'), t('Add from your library'));
  paint(); if (d.paste) { const u = d.paste; d.paste = null; add(u); } setTimeout(() => (d.title ? field.area : name).focus());
  return [h('div.opts', { style: 'margin-top:20px' }, h('div.two', null, h('div', null, h('label', { htmlFor: 'pn' }, t('Name of the project')), name), h('div', null, h('span.lab', null, t('Write the files in')), pick({ box: true, label: t('Write the files in'), options: langs(), value: d.language, onpick: (v) => { d.language = v; } }))), h('div', null, h('label', { htmlFor: 'pg' }, t('What should this skill help you do? (optional)')), goal)),
    field.el, list, h('div.row.wrap', { style: 'margin-top:18px' }, btn, lib, hint)];
}

function card(v, drop, extra) {
  const el = h('article.vid', { 'data-key': v.key, class: `${v.state || ''}${v.bad ? ' bad' : ''}` }, h('span.pic2', null, v.thumb ? h('img', { src: small(v.thumb), alt: '', loading: 'lazy' }) : icon('video'), h('b.num', null, v.n)), h('div.grow', null, h('h3', null, v.title), h('p', { class: v.bad ? 'badtext' : 'mute' }, v.sub), extra), v.act, drop && h('button.btn.bare.sq', { tip: t('Remove'), onclick: () => drop(el) }, icon('x')));
  return el;
}

const DOING = { queued: 'Waiting its turn', reading: 'Reading what was said', studying: 'Studying it with AI' };
const NOTES = { tool: 'Getting the video reader (first time only)', audio: 'Getting the audio', speech: 'Transcribing the speech', model: 'Getting the language model for speech (first time only)' };
/** The "Videos" tab of a project. Repaints itself while the videos are studied. */
export function videosTab({ S, id, conflicts = [], seek, combine }) {
  const list = h('div.vids'), bar = h('div'), more = h('div'); let sig = '';
  const f = () => S.forges.get(id), field = adder({ onadd: async (urls) => { const x = await api(`/projects/${id}/videos`, { method: 'POST', body: { urls } }); S.forges.set(id, x); paint(); }, taken: () => new Set(f().project.videos.map((v) => v.source.url)) });
  const paint = () => {
    const x = f(); if (!x?.project) return; const p = x.project, now = JSON.stringify([p, x.status, getLang()]); if (now === sig) return; sig = now;
    const left = pending(x), ok = p.videos.filter((v) => v.status === 'ready').length, fresh = p.videos.filter((v) => v.status === 'ready' && !p.built.includes(v.key)).length, has = !!x.title;
    const btn = h('button.btn.main', { disabled: !ok, onclick: () => doing(btn, () => combine()) }, icon('merge'), has ? t('Update skill') : t('Combine now'));
    const text = left ? (p.auto ? t('Studying {a} of {b}. The skill is made when they are all ready.', { a: p.videos.length - left, b: p.videos.length }) : t('Studying {a} of {b}', { a: p.videos.length - left, b: p.videos.length })) : !p.videos.length ? t('Add the first video to begin.') : !ok ? t('None of these videos could be used. Add others or try again.') : has && p.dirty ? (fresh ? (fresh === 1 ? t('1 new video is ready to join the skill.') : t('{n} new videos are ready to join the skill.', { n: fresh })) : t('The videos changed. Update the skill to match.')) : has ? t('The skill includes all {n} videos.', { n: ok }) : t('{n} videos are ready.', { n: ok });
    const show = !left && ok && (!has || p.dirty);
    morph(bar, () => bar.replaceChildren(h('div.status', { class: show ? 'call' : '' }, left ? h('span.busy') : icon(show ? 'merge' : ok ? 'check' : 'info'), h('span.grow.num', null, text), show && btn, left > 0 && h('button.btn.bare', { onclick: (e) => doing(e.currentTarget, () => api(`/forges/${id}/cancel`, { method: 'POST' })) }, t('Stop')), left > 0 && h('span.gauge', null, h('i', { style: `width:${((p.videos.length - left) / p.videos.length) * 100}%` })))));
    flip(list, () => list.replaceChildren(...p.videos.map((v, i) => {
      const busy = PENDING.includes(v.status), used = p.built.includes(v.key);
      return card({ key: v.key, n: i + 1, thumb: v.source.thumb, title: v.source.title, bad: v.status === 'failed' && v.error?.code !== 'cancelled', state: busy ? 'busy2' : used ? 'used' : '',
        sub: busy ? t(NOTES[v.note] || DOING[v.status]) : v.status === 'failed' ? t(v.error?.message || 'Failed') : [v.source.channel, v.source.duration && clock(v.source.duration), v.found ? (v.found === 1 ? t('1 step found') : t('{n} steps found', { n: v.found })) : t('Ideas and tips'), v.reused && t('from your library')].filter(Boolean).join(', '),
        act: v.status === 'failed' ? h('button.btn.bare.sq', { tip: t('Try again'), onclick: () => api(`/projects/${id}/videos/${v.key}/retry`, { method: 'POST' }).catch(fail) }, icon('redo')) : v.status === 'ready' && v.source.url ? [h('button.btn.bare.sq', { tip: t('Read it again'), onclick: () => api(`/projects/${id}/videos/${v.key}/retry`, { method: 'POST' }).catch(fail) }, icon('redo')), h('button.btn.bare.sq', { tip: t('Play'), onclick: () => (has ? seek(0, v.key) : window.open(v.source.url)) }, icon('play'))] : null,
      }, async (el) => { try { S.forges.set(id, await api(`/projects/${id}/videos/${v.key}`, { method: 'DELETE' })); await leave(el); paint(); } catch (e) { fail(e); } }, v.gave && h('p.gave', null, v.gave));
    })));
  };
  if (conflicts.length) more.append(h('section.set', { style: 'margin-top:14px' }, h('h2', null, t('Where the videos disagree')), h('p.mute', null, t('What the skill does in each case, and why.')), conflicts.map((c) => h('div.clash', null, h('h3', null, c.topic), h('p', null, c.choice), h('p.mute', null, c.why)))));
  S.paintVideos = paint; paint();
  return h('div', null, bar, field.el, list, more);
}
export { toast };
