// Everything lives in one folder on this computer: forges, transcripts and settings.
import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { wire } from './graph.mjs';
import { AppError } from './util.mjs';

const read = (file, fallback) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; } };
function write(file, value, mode = 0o600) {
  writeFileSync(`${file}.tmp`, JSON.stringify(value, null, 1), { mode });
  renameSync(`${file}.tmp`, file); chmodSync(file, mode);
}
const DEFAULTS = { provider: 'claude', providers: {}, language: 'video', review: true, updates: true, ui: 'en', theme: 'dark', token: '' };

export class Store {
  constructor(dir) {
    this.dir = dir; this.forgesDir = path.join(dir, 'forges');
    mkdirSync(this.forgesDir, { recursive: true, mode: 0o700 });
    this.settingsFile = path.join(dir, 'settings.json');
    this.settings = { ...DEFAULTS, ...read(this.settingsFile, {}) };
    if (!this.settings.token) { this.settings.token = randomBytes(24).toString('hex'); this.saveSettings({}); }
    this.forges = new Map();
    for (const id of readdirSync(this.forgesDir)) {
      const f = read(path.join(this.forgesDir, id, 'forge.json'));
      if (!f?.id) continue;
      for (const v of f.videos || []) if (v.status === 'reading' || v.status === 'studying') v.status = 'queued';
      if (f.videos && ['running', 'queued'].includes(f.status)) { f.status = f.workflow ? 'done' : 'collecting'; f.auto = true; delete f.wip; }
      if (f.status === 'running' || f.status === 'queued') { f.status = 'failed'; f.error = { code: 'interrupted', message: 'SkillTube was closed while this was running.' }; }
      if (f.workflow) wire(f.workflow);
      this.forges.set(id, f);
    }
  }
  saveSettings(patch) { Object.assign(this.settings, patch); write(this.settingsFile, this.settings); return this.settings; }
  path(id) { if (!/^[a-z0-9]{6,20}$/.test(id)) throw new AppError('not_found', 'Not found', 404); return path.join(this.forgesDir, id); }
  get(id) { const f = this.forges.get(String(id)); if (!f) throw new AppError('not_found', 'That forge does not exist.', 404); return f; }
  list() { return [...this.forges.values()].sort((a, b) => b.createdAt - a.createdAt); }
  save(f) { this.forges.set(f.id, f); mkdirSync(this.path(f.id), { recursive: true }); write(path.join(this.path(f.id), 'forge.json'), f); }
  remove(id) { this.get(id); rmSync(this.path(id), { recursive: true, force: true }); this.forges.delete(id); }
  cueFile(id, key) { if (key && !/^v[a-z0-9]{3,12}$/.test(key)) throw new AppError('not_found', 'Not found', 404); return path.join(this.path(id), key ? `cues-${key}.json` : 'cues.json'); }
  cues(id, key) { return read(this.cueFile(id, key), []); }
  saveCues(id, cues, key) { mkdirSync(this.path(id), { recursive: true }); write(this.cueFile(id, key), cues); }
  dropCues(id, key) { rmSync(this.cueFile(id, key), { force: true }); }
}
export { existsSync };
