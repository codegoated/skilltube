// Keeps the app up to date from its GitHub releases. Checks, downloads, verifies, swaps and reopens.
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync } from 'node:fs';
import { access, constants, mkdtemp, readdir, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { AppError, run } from './util.mjs';

export const REPO = 'codegoated/skilltube';
const DAY = 864e5, MAX = 600e6;

/** 1 when a is newer than b, -1 when older, 0 when equal. */
export function compare(a, b) {
  const p = (v) => String(v).replace(/^v/, '').split(/[.-]/).map((x) => (/^\d+$/.test(x) ? Number(x) : -1)), x = p(a), y = p(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return Math.sign(d); }
  return 0;
}

export class Updater {
  constructor({ version, bundle = null, bundleId = 'com.codegoated.skilltube', arch = process.arch, api = `https://api.github.com/repos/${REPO}`, emit = () => {}, quit = () => {} }) {
    Object.assign(this, { bundle, bundleId, arch, api, emit, quit });
    this.state = { status: 'idle', version, checkedAt: null, latest: null, notes: '', progress: 0, error: null, repo: `https://github.com/${REPO}` };
  }
  /** Only files published in this project's own releases. */
  trusted(url) { return String(url).startsWith(`https://github.com/${REPO}/releases/download/`); }
  set(patch) { Object.assign(this.state, patch); this.emit({ type: 'update', update: this.state }); return this.state; }

  async check() {
    if (['checking', 'downloading', 'installing', 'ready'].includes(this.state.status)) return this.state;
    this.set({ status: 'checking', error: null });
    try {
      const res = await fetch(`${this.api}/releases/latest`, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'SkillTube' }, signal: AbortSignal.timeout(20000) });
      if (res.status === 404) return this.set({ status: 'current', checkedAt: Date.now() });
      if (res.status === 403 || res.status === 429) throw new AppError('limit', 'GitHub is limiting requests right now. Try again in an hour.');
      if (!res.ok) throw new Error();
      const r = await res.json(), latest = String(r.tag_name || '').replace(/^v/, '');
      this.asset = (r.assets || []).find((a) => a.name.endsWith(`-mac-${this.arch}.zip`)) || null;
      const newer = compare(latest, this.state.version) > 0;
      return this.set({ status: newer ? 'available' : 'current', latest, notes: String(r.body || '').slice(0, 6000), page: r.html_url, size: this.asset?.size || 0, published: r.published_at, canInstall: !!(this.asset && this.bundle), checkedAt: Date.now() });
    } catch (e) { return this.set({ status: 'error', error: e instanceof AppError ? e.message : 'GitHub could not be reached. Check your internet connection.' }); }
  }

  /** Downloads and checks the new version. Nothing in the installed app is touched yet. */
  async download() {
    if (this.state.status !== 'available') throw new AppError('no_update', 'There is no update to install.');
    const { asset, bundle } = this;
    if (!asset || !bundle) throw new AppError('manual', 'This copy cannot update itself. Download the new version from GitHub.');
    const digest = /^sha256:([a-f0-9]{64})$/.exec(asset.digest || '')?.[1];
    if (!digest) throw new AppError('verify', 'The update could not be verified, so it was not installed.');
    if (!this.trusted(asset.browser_download_url)) throw new AppError('verify', 'The update could not be verified, so it was not installed.');
    await access(path.dirname(bundle), constants.W_OK).catch(() => { throw new AppError('manual', 'This copy cannot update itself. Download the new version from GitHub.'); });
    this.set({ status: 'downloading', progress: 0, error: null });
    const dir = await mkdtemp(path.join(tmpdir(), 'skilltube-update-'));
    try {
      const res = await fetch(asset.browser_download_url, { signal: AbortSignal.timeout(30 * 60e3) }); if (!res.ok || !res.body) throw new Error('download');
      const zip = path.join(dir, 'update.zip'), out = createWriteStream(zip), hash = createHash('sha256'); let got = 0, shown = 0;
      for await (const chunk of res.body) {
        got += chunk.length; if (got > MAX) throw new Error('size'); hash.update(chunk);
        if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
        const p = asset.size ? got / asset.size : 0; if (p - shown > 0.01) { shown = p; this.set({ progress: Math.min(1, p) }); }
      }
      await new Promise((ok, no) => { out.on('error', no); out.end(ok); });
      if (hash.digest('hex') !== digest) throw new AppError('verify', 'The update could not be verified, so it was not installed.');
      this.set({ status: 'installing', progress: 1 });
      if ((await run('/usr/bin/ditto', ['-x', '-k', zip, path.join(dir, 'new')])).code) throw new Error('unzip');
      const name = (await readdir(path.join(dir, 'new'))).find((n) => n.endsWith('.app')), fresh = name && path.join(dir, 'new', name);
      if (!fresh) throw new Error('empty');
      const read = async (key) => (await run('/usr/bin/plutil', ['-extract', key, 'raw', '-o', '-', path.join(fresh, 'Contents/Info.plist')])).out.trim();
      const intact = !(await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', fresh])).code;
      if (!intact || (await read('CFBundleIdentifier')) !== this.bundleId || compare(await read('CFBundleShortVersionString'), this.state.version) <= 0) throw new AppError('verify', 'The update could not be verified, so it was not installed.');
      this.fresh = fresh; this.dir = dir;
      return this.set({ status: 'ready' });
    } catch (e) {
      await rm(dir, { recursive: true, force: true });
      if (!(e instanceof AppError)) console.error('update', e.message);
      this.set({ status: 'available', progress: 0, error: e instanceof AppError ? e.message : 'The update could not be downloaded. Try again.' });
      throw e instanceof AppError ? e : new AppError('download', 'The update could not be downloaded. Try again.');
    }
  }

  /** Waits for the app to close, swaps it (putting the old one back if that fails) and opens the new one. */
  restart() {
    if (this.state.status !== 'ready' || !existsSync(this.fresh)) throw new AppError('no_update', 'There is no update to install.');
    const script = `
i=0; while kill -0 "$1" 2>/dev/null && [ $i -lt 150 ]; do sleep 0.2; i=$((i+1)); done
kill -0 "$1" 2>/dev/null && exit 1
if mv "$3" "$4/old.app"; then
  if ditto "$2" "$3"; then :; else rm -rf "$3"; mv "$4/old.app" "$3"; fi
fi
if [ -n "$5" ]; then open -n --env SKILLTUBE_HOME="$5" "$3"; else open "$3"; fi
rm -rf "$4"`;
    spawn('/bin/sh', ['-c', script, 'sh', String(process.pid), this.fresh, this.bundle, this.dir, process.env.SKILLTUBE_HOME || ''], { detached: true, stdio: 'ignore' }).unref();
    setTimeout(() => this.quit(), 150);
    return { ok: true };
  }
  watch(enabled) {
    const go = () => { if (enabled() && !(this.state.checkedAt && Date.now() - this.state.checkedAt < DAY * 0.9)) this.check(); };
    setTimeout(go, 4000).unref?.(); setInterval(go, DAY / 4).unref?.();
  }
}
