// Development only: drives the hidden window and saves pictures of each screen.
import { mkdirSync, writeFileSync } from 'node:fs';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export default async function shots(win, forge, app) {
  const dir = process.env.SKILLTUBE_SHOTS; mkdirSync(dir, { recursive: true });
  win.webContents.on('console-message', (e) => { if (e.level === 'error' || e.level === 'warning') console.log('PAGE', e.level, e.message); });
  const js = (c) => win.webContents.executeJavaScript(c).catch((e) => console.log('JS', e.message));
  const shot = async (n) => { win.showInactive?.call && 0; const i = await win.webContents.capturePage(undefined, { stayHidden: true }); writeFileSync(`${dir}/${n}.png`, i.toPNG()); console.log('shot', n, i.getSize()); };
  app.dock?.hide();
  if (win.webContents.isLoading()) await new Promise((r) => win.webContents.once('did-finish-load', r));
  await wait(1500);
  for (const s of JSON.parse(process.env.SKILLTUBE_STEPS)) {
    if (s.js) { const r = await js(s.js); if (r !== undefined && r !== null) console.log('=>', typeof r === 'string' ? r : JSON.stringify(r)); }
    if (s.size) win.setSize(...s.size);
    if (s.until) { const end = Date.now() + 300000; while (Date.now() < end && !(await js(s.until))) await wait(500); }
    await wait(s.wait ?? 600);
    if (s.shot) await shot(s.shot);
  }
  app.quit();
}
