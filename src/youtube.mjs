// Reads public YouTube pages: details, captions, search. No API key.
import { AppError, clock } from './util.mjs';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
const HEADERS = { 'user-agent': UA, 'accept-language': 'en-US,en;q=0.9' };
const CLIENTS = [
  { clientName: 'ANDROID', clientVersion: '20.10.38', hl: 'en' },
  { clientName: 'IOS', clientVersion: '20.10.4', hl: 'en' },
];

export function parseUrl(input) {
  const raw = String(input || '').trim();
  if (/^[\w-]{11}$/.test(raw) && /[A-Z\d_-]/.test(raw)) return { kind: 'youtube', id: raw, url: `https://www.youtube.com/watch?v=${raw}` };
  let u;
  try { u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { return null; }
  const host = u.hostname.replace(/^(www|m|music)\./, '').toLowerCase();
  if (host === 'youtu.be' || host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const id = host === 'youtu.be' ? u.pathname.slice(1, 12)
      : u.searchParams.get('v') || u.pathname.match(/^\/(?:shorts|live|embed|v)\/([\w-]{11})/)?.[1];
    return id && /^[\w-]{11}$/.test(id) ? { kind: 'youtube', id, url: `https://www.youtube.com/watch?v=${id}` } : null;
  }
  if (host === 'instagram.com') {
    const m = u.pathname.match(/\/(?:reel|reels|p|tv)\/([\w-]+)/);
    return m ? { kind: 'instagram', id: m[1], url: `https://www.instagram.com/reel/${m[1]}/` } : null;
  }
  return null;
}

const net = (signal) => (signal ? AbortSignal.any([signal, AbortSignal.timeout(30000)]) : AbortSignal.timeout(30000));
async function get(url, signal) {
  let res;
  try { res = await fetch(url, { headers: HEADERS, signal: net(signal) }); }
  catch (e) {
    if (signal?.aborted) throw new AppError('cancelled', 'Cancelled');
    throw new AppError('offline', 'YouTube could not be reached. Check your internet connection.');
  }
  if (res.status === 429) throw new AppError('rate_limited', 'YouTube is limiting requests right now. Wait a few minutes and try again.');
  return res.text();
}

let apiKey = null;
async function key(id, signal) {
  if (!apiKey) apiKey = (await get(`https://www.youtube.com/watch?v=${id}`, signal)).match(/"INNERTUBE_API_KEY":\s*"([^"]+)"/)?.[1] || null;
  if (!apiKey) throw new AppError('blocked', 'YouTube did not answer as expected. Try again in a few minutes.');
  return apiKey;
}

const ALIAS = { iw: 'he', in: 'id', ji: 'yi', jw: 'jv', tl: 'fil', no: 'nb' };
const base = (c) => { const b = String(c || '').toLowerCase().split('-')[0]; return ALIAS[b] || b; };

/**
 * The language the video was recorded in. YouTube dubs many videos automatically and lists the captions of every dub,
 * in alphabetical order, next to the real ones. The original audio is the one named "original", with an id ending in ".4".
 */
export function originalLang(player) {
  const s = player?.streamingData, audio = [...(s?.adaptiveFormats || []), ...(s?.formats || [])].map((f) => f.audioTrack && { ...f.audioTrack, dub: f.isAutoDubbed || f.audioTrack.isAutoDubbed }).filter(Boolean);
  const ids = (player?.captions?.playerCaptionsTracklistRenderer?.audioTracks || []).map((a) => a.audioTrackId || '');
  const real = audio.find((a) => /\.4$/.test(a.id)) || audio.find((a) => !a.dub && /\boriginal\b/i.test(a.displayName));
  return base((real?.id || ids.find((id) => /\.4$/.test(id)) || '').split('.')[0]) || null;
}

/** Marks the captions made from a dubbed voice instead of from what the author said. */
export function markDubs(tracks, original) {
  const auto = tracks.filter((t) => t.kind === 'asr'), synced = (t) => /[?&]variant=timing-optimized\b/.test(t.url || '');
  const hint = auto.length > 1 && !auto.every(synced); // without a known original, dubs still carry this variant
  for (const t of auto) t.dub = original ? base(t.lang) !== original : hint && synced(t);
  return tracks;
}

/** Best caption track: the author's own captions in the spoken language, else automatic ones. Dubs are the last resort. */
export function pickTrack(tracks, renderer, wanted, original) {
  if (!tracks.length) return null;
  const manualFirst = (list) => list.find((t) => t.kind !== 'asr') || list[0];
  if (wanted) {
    const [lang, kind] = String(wanted).split(':');
    const hit = tracks.find((t) => t.id === wanted) || tracks.find((t) => t.lang === lang && t.kind === kind) || manualFirst(tracks.filter((t) => t.lang === wanted));
    if (hit) return hit;
  }
  const real = tracks.filter((t) => !t.dub), spoken = original || base(real.find((t) => t.kind === 'asr')?.lang);
  const own = spoken && manualFirst(real.filter((t) => base(t.lang) === spoken));
  if (own) return own;
  const audio = renderer?.audioTracks?.[renderer.defaultAudioTrackIndex ?? 0], preset = tracks[audio?.defaultCaptionTrackIndex ?? -1];
  if (preset && !preset.dub) return preset;
  const rest = real.length ? real : tracks;
  return rest.find((t) => base(t.lang) === 'en') || rest.find((t) => base(t.lang) === 'es') || rest[0];
}

export function parseChapters(description) {
  const out = [];
  for (const line of String(description || '').split('\n')) {
    const m = line.match(/^\W*((?:\d{1,2}:)?\d{1,2}:\d{2})\W+(.{2,100})$/);
    if (m) out.push({ t: m[1].split(':').reduce((a, b) => a * 60 + Number(b), 0), title: m[2].trim() });
  }
  return out.length >= 2 ? out : [];
}

export async function videoInfo(id, { wanted, signal } = {}) {
  const k = await key(id, signal);
  let last = null;
  for (const client of CLIENTS) {
    let j;
    try {
      const res = await fetch(`https://www.youtube.com/youtubei/v1/player?key=${k}`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal: net(signal),
        body: JSON.stringify({ context: { client }, videoId: id }),
      });
      j = await res.json();
    } catch { if (signal?.aborted) throw new AppError('cancelled', 'Cancelled'); continue; }
    last = j;
    if (j.playabilityStatus?.status !== 'OK' || !j.videoDetails) continue;
    const d = j.videoDetails, r = j.captions?.playerCaptionsTracklistRenderer;
    const original = originalLang(j), tracks = (r?.captionTracks || []).map((t, i) => ({
      id: `${t.languageCode}:${t.kind || 'manual'}:${i}`, lang: t.languageCode, kind: t.kind || 'manual',
      label: t.name?.simpleText || t.name?.runs?.map((x) => x.text).join('') || t.languageCode, url: t.baseUrl,
    }));
    markDubs(tracks, original);
    return {
      kind: 'youtube', id, url: `https://www.youtube.com/watch?v=${id}`, title: d.title, channel: d.author,
      duration: Number(d.lengthSeconds) || 0, live: !!d.isLive, description: d.shortDescription || '',
      thumb: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, chapters: parseChapters(d.shortDescription),
      tracks, original, track: pickTrack(tracks, r, wanted, original),
    };
  }
  const st = last?.playabilityStatus;
  const reason = st?.reason || '';
  if (st?.status === 'LOGIN_REQUIRED' && /bot/i.test(reason)) throw new AppError('blocked', 'YouTube is asking this network to prove it is not a bot. Wait a while, or paste the transcript instead.');
  if (/age|inappropriate/i.test(reason)) throw new AppError('restricted', 'This video is age-restricted, so it cannot be read.');
  if (/private/i.test(reason) || st?.status === 'LOGIN_REQUIRED') throw new AppError('private', 'This video is private. Only public or unlisted videos work.');
  if (!last) throw new AppError('offline', 'YouTube could not be reached. Check your internet connection.');
  throw new AppError('unavailable', reason || 'This video is not available.');
}

export function parseJson3(data) {
  const cues = [];
  for (const e of data.events || []) {
    if (!e.segs || e.aAppend) continue;
    const text = e.segs.map((s) => s.utf8 || '').join('').replace(/\s+/g, ' ').trim();
    if (text) cues.push({ t: (e.tStartMs || 0) / 1000, d: (e.dDurationMs || 0) / 1000, text });
  }
  return cues;
}

export async function captions(track, signal) {
  const text = await get(`${track.url.replace(/&fmt=\w+/, '')}&fmt=json3`, signal);
  let cues = [];
  try { cues = parseJson3(JSON.parse(text)); } catch { /* handled below */ }
  if (!cues.length) throw new AppError('no_captions', 'The captions came back empty. Try again in a moment.');
  return cues;
}

function initialData(html) {
  const at = html.indexOf('var ytInitialData = ');
  if (at < 0) return null;
  const start = at + 20, end = html.indexOf(';</script>', start);
  try { return JSON.parse(html.slice(start, end)); } catch { return null; }
}

export function playlistId(input) {
  try { const u = new URL(/^https?:/i.test(input) ? input : `https://${input}`), id = u.searchParams.get('list'); return /(^|\.)youtube\.com$/.test(u.hostname) && u.pathname === '/playlist' && /^[\w-]{10,64}$/.test(id || '') ? id : null; } catch { return null; }
}
/** The first videos of a public playlist. */
export async function playlist(id, { limit = 25, signal } = {}) {
  const data = initialData(await get(`https://www.youtube.com/playlist?list=${id}`, signal)), out = new Map();
  const text = (x) => x?.simpleText || x?.runs?.map((r) => r.text).join('') || x?.content || '';
  (function walk(n) {
    if (!n || typeof n !== 'object' || out.size >= limit) return;
    const v = n.playlistVideoRenderer, m = n.lockupViewModel, vid = v?.videoId || (m?.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO' ? m.contentId : null);
    if (vid) {
      if (/^[\w-]{11}$/.test(vid) && !(v && v.isPlayable === false)) out.set(vid, { id: vid, url: `https://www.youtube.com/watch?v=${vid}`, title: text(v?.title) || text(m?.metadata?.lockupMetadataViewModel?.title) || vid, channel: text(v?.shortBylineText), duration: Number(v?.lengthSeconds) || 0, thumb: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg` });
      return;
    }
    for (const c of Array.isArray(n) ? n : Object.values(n)) walk(c);
  })(data?.contents);
  if (!out.size) throw new AppError('playlist', 'No videos could be read from that playlist. It may be private or empty.');
  return [...out.values()];
}

export async function search(query, { limit = 12, signal } = {}) {
  const data = initialData(await get(`https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`, signal));
  const found = [];
  const text = (x) => x?.simpleText || x?.runs?.map((r) => r.text).join('') || '';
  (function walk(n) {
    if (!n || typeof n !== 'object' || found.length >= limit) return;
    if (n.videoRenderer?.videoId) {
      const v = n.videoRenderer;
      found.push({
        id: v.videoId, url: `https://www.youtube.com/watch?v=${v.videoId}`, title: text(v.title), channel: text(v.ownerText),
        length: text(v.lengthText), views: text(v.shortViewCountText), published: text(v.publishedTimeText),
        thumb: `https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg`,
        captions: (v.badges || []).some((b) => b.metadataBadgeRenderer?.label === 'CC'),
      });
      return;
    }
    for (const c of Array.isArray(n) ? n : Object.values(n)) walk(c);
  })(data);
  if (!data) throw new AppError('blocked', 'YouTube search did not answer as expected. Try again in a moment.');
  return found.filter((v) => v.length);
}

export { clock };
