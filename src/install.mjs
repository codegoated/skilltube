// Puts a skill where agents look for it, and connects agents to SkillTube.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { skillFolder } from './forge.mjs';
import { findBin } from './llm.mjs';
import { AppError, run } from './util.mjs';

export const TARGETS = {
  claude: { label: 'Claude Code', dir: () => path.join(homedir(), '.claude/skills') },
  codex: { label: 'Codex', dir: () => path.join(homedir(), '.agents/skills') },
  cursor: { label: 'Cursor', dir: () => path.join(homedir(), '.cursor/skills') },
};
const MARK = 'generator: skilltube';

export function install(f, { target, folder, layout, replace }) {
  if (f.status !== 'done') throw new AppError('not_ready', 'This forge is not finished yet.');
  let dir;
  if (folder) {
    if (!path.isAbsolute(folder) || !existsSync(folder) || !statSync(folder).isDirectory()) throw new AppError('folder', 'That folder does not exist.');
    dir = path.join(folder, { claude: '.claude/skills', agents: '.agents/skills', github: '.github/skills' }[layout] || '.claude/skills');
  } else if (TARGETS[target]) dir = TARGETS[target].dir();
  else throw new AppError('target', 'Choose where to install it.');
  const { name, files } = skillFolder(f, false), dest = path.join(dir, name), current = path.join(dest, 'SKILL.md');
  if (existsSync(dest) && !replace) {
    const mine = existsSync(current) && readFileSync(current, 'utf8').includes(MARK);
    throw new AppError('exists', mine ? `"${name}" is already installed there. Replace it?` : `A different skill called "${name}" is already there. Replace it?`, 409);
  }
  for (const [rel, content] of Object.entries(files)) {
    const file = path.join(dir, rel);
    mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, content);
  }
  return { path: dest };
}

export function connection(ctx) {
  const url = `http://127.0.0.1:${ctx.port}/mcp`, auth = `Authorization: Bearer ${ctx.token}`;
  return {
    url, token: ctx.token, stdio: ctx.stdio,
    claude: `claude mcp add --scope user --transport http skilltube ${url} --header "${auth}"`,
    codex: ctx.stdio ? `codex mcp add skilltube --env ELECTRON_RUN_AS_NODE=1 -- "${ctx.stdio.command}" "${ctx.stdio.args[0]}"` : '',
    json: JSON.stringify({ mcpServers: { skilltube: ctx.stdio || { url, headers: { Authorization: `Bearer ${ctx.token}` } } } }, null, 2),
    installed: { claude: !!findBin('claude'), codex: !!findBin('codex') },
  };
}

export async function connect(ctx, target) {
  const bin = findBin(target);
  if (!bin || !['claude', 'codex'].includes(target)) throw new AppError('missing', 'That app is not installed on this computer.');
  await run(bin, ['mcp', 'remove', ...(target === 'claude' ? ['--scope', 'user'] : []), 'skilltube'], { timeout: 30000 }).catch(() => {});
  const args = target === 'claude'
    ? ['mcp', 'add', '--scope', 'user', '--transport', 'http', 'skilltube', `http://127.0.0.1:${ctx.port}/mcp`, '--header', `Authorization: Bearer ${ctx.token}`]
    : ['mcp', 'add', 'skilltube', '--env', 'ELECTRON_RUN_AS_NODE=1', '--', ctx.stdio.command, ...ctx.stdio.args];
  const r = await run(bin, args, { timeout: 30000 });
  if (r.code) throw new AppError('connect', `It could not be connected: ${(r.err || r.out).trim().slice(0, 200)}`);
  return { ok: true };
}
