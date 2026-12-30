// For agents that start MCP servers themselves. Passes messages to the running app, opening it if needed.
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';

const dir = process.env.SKILLTUBE_HOME || (process.platform === 'darwin' ? path.join(homedir(), 'Library/Application Support/SkillTube')
  : process.platform === 'win32' ? path.join(process.env.APPDATA || homedir(), 'SkillTube') : path.join(homedir(), '.config/SkillTube'));
const where = () => { try { return JSON.parse(readFileSync(path.join(dir, 'runtime.json'), 'utf8')); } catch { return null; } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const alive = async () => { const r = where(); if (!r) return null; try { return (await fetch(`http://127.0.0.1:${r.port}/health`)).ok ? r : null; } catch { return null; } };

let opening = null;
async function app() {
  let r = await alive();
  if (r) return r;
  opening ||= (async () => {
    if (process.platform === 'darwin') execFile('/usr/bin/open', ['-gj', '-b', 'com.codegoated.skilltube'], () => {});
    for (let i = 0; i < 40; i++) { await wait(400); r = await alive(); if (r) return r; }
    return null;
  })().finally(() => { opening = null; });
  return opening;
}
createInterface({ input: process.stdin }).on('line', async (line) => {
  let msg; try { msg = JSON.parse(line); } catch { return; }
  const say = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
  try {
    const r = await app();
    if (!r) throw new Error('SkillTube is not running. Open the app and try again.');
    const res = await fetch(`http://127.0.0.1:${r.port}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${r.token}` }, body: JSON.stringify(msg) });
    if (res.status !== 202) say(await res.json());
  } catch (e) { if (msg.id != null) say({ jsonrpc: '2.0', id: msg.id, error: { code: -32000, message: e.message } }); }
});
