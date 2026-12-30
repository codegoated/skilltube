// About: version, updates, the author and the links people look for.
import { getLang, t } from '/i18n.js';
import { h, icon } from '/dom.js';
import { api, copyTo, doing, fail, switcher } from '/controls.js';
import { morph } from '/motion.js';

const REPO = 'https://github.com/codegoated/skilltube';
const mb = (n) => (n ? `${Math.round(n / 1e6)} MB` : '');
const plainNotes = (text) => String(text || '').split('\n').map((l) => l.trim()).filter((l) => /^[-*] /.test(l)).slice(0, 8).map((l) => l.slice(2).replace(/\*\*|`/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'));

export function aboutPage({ S, social, patchSettings }) {
  const card = h('div.update'); let sig = '';
  const act = (what) => api(`/update/${what}`, { method: 'POST' }).then((u) => { if (u.status) { S.update = u; paint(); } });
  const paint = () => {
    const u = S.update || { status: 'idle' }, now = JSON.stringify([{ ...u, progress: 0 }, getLang()]); const bar = card.querySelector('.gauge i');
    if (u.status === 'downloading' && bar) { bar.style.width = `${u.progress * 100}%`; card.querySelector('.pc').textContent = `${Math.round(u.progress * 100)}%`; return; }
    if (now === sig) return; sig = now;
    const button = (label, ic, what) => { const b = h('button.btn.main', { onclick: () => doing(b, () => act(what)) }, icon(ic), label); return b; };
    const again = () => { const b = h('button.btn', { onclick: () => doing(b, () => act('check')) }, icon('redo'), t('Check for updates')); return b; };
    const when = u.checkedAt && t('Checked at {x}', { x: new Date(u.checkedAt).toLocaleTimeString(getLang(), { hour: 'numeric', minute: '2-digit' }) });
    const page = u.page || `${REPO}/releases/latest`, notes = plainNotes(u.notes);
    const view = {
      idle: () => [icon('redo'), t('Updates come from GitHub'), t('Look for a newer version whenever you want.'), again()], none: () => [icon('info'), t('Updates come from GitHub'), '', h('a.btn', { href: page, target: '_blank', rel: 'noopener' }, icon('open'), t('Open on GitHub'))],
      checking: () => [h('span.busy'), t('Looking for updates'), ''], current: () => [icon('check'), t('SkillTube is up to date'), when, again()], error: () => [icon('warn'), t('The check did not work'), t(u.error || ''), again()],
      available: () => [icon('load'), t('Version {x} is available', { x: u.latest }), u.error ? t(u.error) : [t('You have {x}', { x: u.version }), mb(u.size)].filter(Boolean).join(', '), u.canInstall ? button(t('Update now'), 'load', 'download') : h('a.btn.main', { href: page, target: '_blank', rel: 'noopener' }, icon('open'), t('Download from GitHub'))],
      downloading: () => [h('span.busy'), t('Downloading version {x}', { x: u.latest }), h('span.pc.num', null, `${Math.round(u.progress * 100)}%`)], installing: () => [h('span.busy'), t('Checking the download'), t('Its signature and contents are verified before anything changes.')],
      ready: () => [icon('check'), t('Version {x} is ready', { x: u.latest }), t('SkillTube closes and opens again with the new version. Your library stays as it is.'), button(t('Restart and update'), 'redo', 'restart')],
    }[u.status];
    const [mark, title, sub, btn] = view();
    morph(card, () => { card.className = `update ${u.status}`; card.replaceChildren(...[h('div.row', { style: 'gap:14px' }, h('span.tile', null, mark), h('div.grow', null, h('h3', null, title), sub && h('p.mute', null, sub)), btn), ['available', 'ready'].includes(u.status) && notes.length && h('ul.notes', null, notes.map((n) => h('li', null, n))), u.status === 'downloading' && h('span.gauge', null, h('i', { style: `width:${u.progress * 100}%` }))].filter(Boolean)); });
  };
  S.paintUpdate = paint;
  api('/update').then((u) => { S.update = u; paint(); if (u.status === 'idle' && S.settings.updates) act('check').catch(fail); }).catch(fail);
  const link = (ic, label, sub, href) => h('a.linkrow', { href, target: '_blank', rel: 'noopener' }, h('span.tile', null, icon(ic)), h('span.grow', null, h('h3', null, label), h('span.mute', null, sub)), icon('open'));
  const ver = h('button.ver.num', { tip: t('Copy version'), onclick: () => copyTo(ver, `SkillTube ${S.settings.version} (${S.settings.platform} ${S.settings.arch})`) }, `${t('Version')} ${S.settings.version}`, icon('copy'));
  const auto = switcher(S.settings.updates, t('Look for updates automatically'), (v, undo) => patchSettings({ updates: v }).catch((e) => { undo(); fail(e); }));
  paint();
  return h('div.col.top.about', null,
    h('header.badge3', null, h('img.mk', { src: '/mark.png', alt: '' }), h('div', null, h('img.wm', { src: '/wordmark.png', alt: 'SkillTube' }), h('p.mute', null, t('Turn tutorial videos into skills your AI agents can follow.')), ver)),
    card, h('div.line', { style: 'padding:14px 2px 4px' }, h('div', null, h('h3', null, t('Look for updates automatically')), h('p.mute', null, t('Asks GitHub for the newest version every few hours. Nothing about you is sent.'))), auto),
    h('section.author', null, h('a.face', { href: 'https://github.com/codegoated', target: '_blank', rel: 'noopener', 'aria-label': '@Codegoated' }, h('img', { src: '/codegoated.png', alt: '' })), h('div.grow', null, h('p.mute', null, t('Made by')), h('h2', null, '@Codegoated')), h('div.socials', null, social('github', 'GitHub', 'https://github.com/codegoated'), social('instagram', 'Instagram', 'https://www.instagram.com/emersonquezada_'), social('x', 'X', 'https://x.com/emersonquezadaa'))),
    h('section.links', null, link('files', t('Source code'), t('Open source on GitHub'), REPO), link('bug', t('Report a problem'), t('Tell what happened and how to repeat it'), `${REPO}/issues/new/choose`), link('book', t('What is new'), t('Changes in every version'), `${REPO}/releases`), link('scale', t('MIT License'), t('Free to use, change and share'), `${REPO}/blob/main/LICENSE`)),
    h('p.hint', { style: 'margin-top:22px' }, t('SkillTube is an independent project. It is not affiliated with YouTube, Instagram or the AI companies it works with.')));
}
