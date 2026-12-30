import { spawn } from 'node:child_process';

export class AppError extends Error {
  constructor(code, message, status = 400) { super(message); this.code = code; this.status = status; }
}

export const clock = (s) => {
  s = Math.max(0, Math.floor(s || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${String(m).padStart(2, '0')}:${x}`;
};

export const parseClock = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const parts = String(v ?? '').replace(/[^\d:]/g, '').split(':').filter(Boolean).map(Number);
  return parts.reduce((a, b) => a * 60 + b, 0);
};

export const slugify = (text, fallback = 'video-skill') => {
  let s = String(text || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    // Agent Skills reserves these words in names.
    .split('-').filter((w) => w && w !== 'claude' && w !== 'anthropic').join('-')
    .slice(0, 60).replace(/^-+|-+$/g, '');
  return s || fallback;
};

/** Run a program without a shell. Resolves with stdout; kills it on abort. */
export function run(cmd, args, { input, env, cwd, signal, onStdout, onStderr, timeout = 15 * 60e3 } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new AppError('cancelled', 'Cancelled'));
    const child = spawn(cmd, args, { env: env || process.env, cwd, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', err = '', why = null;
    const stop = (error) => { why = error; child.kill('SIGTERM'); setTimeout(() => child.kill('SIGKILL'), 2000).unref(); };
    const timer = setTimeout(() => stop(new AppError('timeout', 'It took too long and was stopped.')), timeout);
    const onAbort = () => stop(new AppError('cancelled', 'Cancelled'));
    signal?.addEventListener('abort', onAbort, { once: true });
    child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d) => { out += d; onStdout?.(d); });
    child.stderr.on('data', (d) => { err = (err + d).slice(-20000); onStderr?.(d); });
    child.stdin.on('error', () => {});
    const done = () => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); };
    child.on('error', (e) => { done(); reject(why || e); });
    child.on('close', (code) => { done(); why ? reject(why) : resolve({ code, out, err }); });
    child.stdin.end(input ?? '');
  });
}
