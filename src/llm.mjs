// One function, many brains: the Claude or ChatGPT plan already signed in on this computer, an API key, or a local model.
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { AppError, run } from './util.mjs';

export const PROVIDERS = {
  claude: { label: 'Claude plan', type: 'cli', models: ['sonnet', 'opus', 'haiku', 'fable'], model: 'sonnet', room: 900000 },
  codex: { label: 'ChatGPT plan (Codex)', type: 'cli', models: [], model: '', room: 500000 },
  anthropic: { label: 'Anthropic API', type: 'key', base: 'https://api.anthropic.com/v1', model: 'claude-sonnet-5-6', room: 500000 },
  openai: { label: 'OpenAI API', type: 'key', base: 'https://api.openai.com/v1', model: '', room: 400000 },
  gemini: { label: 'Gemini API', type: 'key', base: 'https://generativelanguage.googleapis.com/v1beta/openai', model: '', room: 900000 },
  xai: { label: 'Grok API', type: 'key', base: 'https://api.x.ai/v1', model: '', room: 400000 },
  deepseek: { label: 'DeepSeek API', type: 'key', base: 'https://api.deepseek.com/v1', model: 'deepseek-chat', room: 200000 },
  openrouter: { label: 'OpenRouter', type: 'key', base: 'https://openrouter.ai/api/v1', model: '', room: 300000 },
  local: { label: 'Local model (Ollama, LM Studio)', type: 'local', base: 'http://127.0.0.1:11434/v1', model: '', room: 60000 },
};

const PATHS = [path.join(homedir(), '.local/bin'), '/opt/homebrew/bin', '/usr/local/bin', path.join(homedir(), '.claude/local'),
  path.join(homedir(), '.npm-global/bin'), path.join(homedir(), '.bun/bin'), ...(process.env.PATH || '').split(path.delimiter)];
export const findBin = (name) => PATHS.map((p) => p && path.join(p, name)).find((p) => p && existsSync(p)) || null;

function cliEnv() {
  const env = { ...process.env, PATH: [...new Set(PATHS.filter(Boolean))].join(path.delimiter) };
  // The point of the plan providers is to use the plan, never a pay-per-use key that happens to be set.
  for (const k of Object.keys(env)) if (/^(ANTHROPIC_|OPENAI_|CLAUDECODE|CLAUDE_CODE_|ELECTRON_)/.test(k)) delete env[k];
  return env;
}

/** Small JSON Schema check: enough to catch missing or mistyped fields. */
export function check(schema, value, at = '$') {
  if (schema.type === 'object') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return `${at} must be an object`;
    for (const k of schema.required || []) if (!(k in value)) return `${at}.${k} is missing`;
    for (const [k, s] of Object.entries(schema.properties || {})) if (k in value) { const e = check(s, value[k], `${at}.${k}`); if (e) return e; }
  } else if (schema.type === 'array') {
    if (!Array.isArray(value)) return `${at} must be a list`;
    for (let i = 0; i < value.length; i++) { const e = check(schema.items, value[i], `${at}[${i}]`); if (e) return e; }
  } else if (schema.type === 'number' || schema.type === 'integer') {
    if (typeof value !== 'number') return `${at} must be a number`;
  } else if (schema.type === 'boolean') {
    if (typeof value !== 'boolean') return `${at} must be true or false`;
  } else if (typeof value !== 'string') return `${at} must be text`;
  if (schema.enum && !schema.enum.includes(value)) return `${at} must be one of ${schema.enum.join(', ')}`;
  return null;
}

export function extractJson(text) {
  const s = String(text || '').replace(/<think>[\s\S]*?<\/think>/g, '');
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; }
}

function planError(text, name) {
  if (/log ?in|logged out|authenticat|unauthorized|401|oauth/i.test(text)) return new AppError('login', `${name} is not signed in on this computer. Open Terminal, run ${name === 'Claude' ? '"claude"' : '"codex login"'}, sign in, and try again.`);
  if (/limit|quota|429/i.test(text)) return new AppError('limit', `Your ${name} plan reached its usage limit. Wait for it to reset, or pick another AI in Settings.`);
  return new AppError('ai', `${name} could not finish: ${String(text).replace(/\s+/g, ' ').trim().slice(0, 220) || 'no answer'}`);
}

async function viaClaude({ system, prompt, schema, model, signal, onText }) {
  const bin = findBin('claude');
  if (!bin) throw new AppError('missing', 'Claude Code is not installed on this computer. Install it, or pick another AI in Settings.');
  const cwd = await mkdtemp(path.join(tmpdir(), 'skilltube-ai-'));
  let buf = '', final = null;
  const line = (l) => {
    let e; try { e = JSON.parse(l); } catch { return; }
    if (e.type === 'result') final = e;
    const d = e.type === 'stream_event' && e.event?.delta;
    if (d) onText?.(d.partial_json || d.text || '');
  };
  try {
    // No tools, no settings, no MCP servers: the transcript is untrusted text and the model can only answer.
    const r = await run(bin, ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--model', model || 'sonnet',
      '--tools', '', '--strict-mcp-config', '--setting-sources', '', '--no-session-persistence', '--system-prompt', system,
      '--json-schema', JSON.stringify(schema)], {
      input: prompt, cwd, env: cliEnv(), signal,
      onStdout: (d) => { buf += d; const ls = buf.split('\n'); buf = ls.pop(); ls.forEach(line); },
    });
    if (buf) line(buf);
    if (!final || final.is_error) throw planError(final?.result || r.err || '', 'Claude');
    return final.structured_output || extractJson(final.result);
  } finally { await rm(cwd, { recursive: true, force: true }); }
}

/** Codex can run commands, browse and use the person's own connectors. None of that is wanted while it reads a stranger's transcript. */
let guard = null;
const RISKY_FEATURES = /shell|exec|browser|computer|apps|plugin|mcp|web_search|agent|memor|skill|hook|image|connector|tool/;
async function codexGuard(bin) {
  if (guard?.bin === bin) return guard.args;
  const [list, help] = await Promise.all([run(bin, ['features', 'list'], { env: cliEnv(), timeout: 20000 }), run(bin, ['exec', '--help'], { env: cliEnv(), timeout: 20000 })]);
  const on = list.out.split('\n').map((l) => l.trim().split(/\s{2,}/)).filter((c) => c.length >= 3 && c.at(-1) === 'true' && !/removed|deprecated/.test(c[1]) && RISKY_FEATURES.test(c[0])).map((c) => c[0]);
  if (!on.includes('shell_tool') && !/^shell_tool\s.*false/m.test(list.out)) throw new AppError('codex_old', 'This version of Codex cannot be used safely here. Update Codex, or pick another AI in Settings.');
  const flags = ['--ignore-user-config', '--ignore-rules', '--no-subagents', '--no-read-memories'].filter((f) => help.out.includes(f));
  if (!flags.includes('--ignore-user-config')) throw new AppError('codex_old', 'This version of Codex cannot be used safely here. Update Codex, or pick another AI in Settings.');
  guard = { bin, args: [...flags, ...(help.out.includes('--web-search') ? ['--web-search', 'disabled'] : []), ...on.flatMap((f) => ['--disable', f])] };
  return guard.args;
}

async function viaCodex({ system, prompt, schema, model, signal }) {
  const bin = findBin('codex');
  if (!bin) throw new AppError('missing', 'Codex is not installed on this computer. Install it, or pick another AI in Settings.');
  const safe = await codexGuard(bin), cwd = await mkdtemp(path.join(tmpdir(), 'skilltube-ai-'));
  try {
    await writeFile(path.join(cwd, 'schema.json'), JSON.stringify(schema));
    const r = await run(bin, ['exec', '--skip-git-repo-check', '--sandbox', 'read-only', '--ephemeral', ...safe, ...(model ? ['-m', model] : []),
      '--output-schema', 'schema.json', '-o', 'answer.json', '-'], { input: `${system}\n\nAnswer directly. Do not run commands or read files.\n\n${prompt}`, cwd, env: cliEnv(), signal });
    const text = await readFile(path.join(cwd, 'answer.json'), 'utf8').catch(() => '');
    if (!text) throw planError(r.err || r.out, 'Codex');
    return extractJson(text);
  } finally { await rm(cwd, { recursive: true, force: true }); }
}

async function viaHttp(name, { system, prompt, schema, model, key, base, signal }) {
  const def = PROVIDERS[name], root = (base || def.base).replace(/\/$/, '');
  if (def.type === 'key' && !key) throw new AppError('key', `Add your ${def.label} key in Settings first.`);
  if (!(model || def.model)) throw new AppError('model', `Choose a model for ${def.label} in Settings first.`);
  const sys = `${system}\n\nReply with one JSON object and nothing else. It must follow this JSON Schema:\n${JSON.stringify(schema)}`;
  const claude = name === 'anthropic';
  const body = claude
    ? { model: model || def.model, max_tokens: 32000, system: sys, messages: [{ role: 'user', content: prompt }] }
    : { model: model || def.model, messages: [{ role: 'system', content: sys }, { role: 'user', content: prompt }], ...(name === 'local' ? {} : { response_format: { type: 'json_object' } }) };
  let res;
  try {
    res = await fetch(`${root}/${claude ? 'messages' : 'chat/completions'}`, {
      method: 'POST', signal,
      headers: { 'content-type': 'application/json', ...(claude ? { 'x-api-key': key, 'anthropic-version': '2023-06-01' } : key ? { authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify(body),
    });
  } catch {
    if (signal?.aborted) throw new AppError('cancelled', 'Cancelled');
    throw new AppError('ai', `${def.label} could not be reached${def.type === 'local' ? '. Is it running?' : '.'}`);
  }
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new AppError('ai', `${def.label}: ${j.error?.message || `error ${res.status}`}`);
  return extractJson(claude ? (j.content || []).map((c) => c.text || '').join('') : j.choices?.[0]?.message?.content);
}

export async function listModels(name, { key, base } = {}) {
  const def = PROVIDERS[name];
  if (def.type === 'cli') return def.models;
  const res = await fetch(`${(base || def.base).replace(/\/$/, '')}/models`, {
    signal: AbortSignal.timeout(15000),
    headers: name === 'anthropic' ? { 'x-api-key': key || '', 'anthropic-version': '2023-06-01' } : key ? { authorization: `Bearer ${key}` } : {},
  }).catch(() => null);
  if (!res) throw new AppError('ai', `${def.label} could not be reached${def.type === 'local' ? '. Is it running?' : '.'}`);
  if (!res.ok) throw new AppError('key', `${def.label} did not accept that key.`);
  return ((await res.json()).data || []).map((m) => m.id.replace(/^models\//, '')).sort();
}

/** Ask for JSON that follows the schema. One retry when the shape is wrong. */
export async function ask(settings, { system, prompt, schema, signal, onText }) {
  const name = PROVIDERS[settings.provider] ? settings.provider : 'claude';
  const conf = settings.providers?.[name] || {};
  const call = (extra = '') => {
    const o = { system, prompt: prompt + extra, schema, model: conf.model, key: conf.key, base: conf.base, signal, onText };
    return name === 'claude' ? viaClaude(o) : name === 'codex' ? viaCodex(o) : viaHttp(name, o);
  };
  let value = await call();
  let wrong = value ? check(schema, value) : 'the reply was not JSON';
  if (wrong) {
    value = await call(`\n\nYour previous reply was rejected: ${wrong}. Send the complete JSON object again.`);
    wrong = value ? check(schema, value) : 'the reply was not JSON';
  }
  if (wrong) throw new AppError('ai', `The AI answered in the wrong format (${wrong}). Try again or choose a stronger model.`);
  return value;
}
