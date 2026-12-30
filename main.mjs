import { app, BrowserWindow, dialog, Menu, nativeTheme, session, shell } from 'electron';
import { existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Forge } from './src/forge.mjs';
import { serve } from './src/server.mjs';
import { Store } from './src/store.mjs';
import { Updater } from './src/updater.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
if (process.env.SKILLTUBE_HOME) app.setPath('userData', process.env.SKILLTUBE_HOME);
app.setPath('sessionData', path.join(app.getPath('userData'), 'browser'));

let win = null, site = null, store = null;
const picked = new Set();

function open() {
  if (process.env.SKILLTUBE_SHOTS && win) return;
  if (win) { win.show(); win.focus(); return; }
  const mac = process.platform === 'darwin';
  win = new BrowserWindow({
    width: 1320, height: 860, minWidth: 900, minHeight: 600, show: false, title: 'SkillTube',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0f0f11' : '#fafafa',
    ...(mac ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 18 } } : {}),
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  win.once('ready-to-show', () => { if (!process.env.SKILLTUBE_SHOTS) win.show(); });
  win.on('closed', () => { win = null; });
  win.loadURL(site.url);
  return win;
}

app.on('web-contents-created', (_, c) => {
  c.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  c.on('will-navigate', (e, url) => { if (!url.startsWith(`http://127.0.0.1:${site.port}/`)) e.preventDefault(); });
});

const hooks = {
  async pick(kind) {
    const r = await dialog.showOpenDialog(win, kind === 'folder' ? { properties: ['openDirectory', 'createDirectory'] }
      : { properties: ['openFile'], filters: [{ name: 'Video and audio', extensions: ['mp4', 'mov', 'm4v', 'm4a', 'mp3', 'wav', 'aac', 'aiff', 'aif', 'caf'] }] });
    const p = r.canceled ? null : r.filePaths[0];
    if (p) picked.add(p);
    return p;
  },
  allowedFile: (p) => picked.has(p),
  // Only opens Finder at a folder; never runs anything.
  reveal: (p) => { if (typeof p === 'string' && path.isAbsolute(p) && existsSync(p)) shell.showItemInFolder(p); },
};

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', open);
  app.on('activate', open);
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
  app.whenReady().then(async () => {
    const res = app.isPackaged ? process.resourcesPath : path.join(here, 'build');
    const helper = path.join(res, 'transcribe');
    const unpacked = here.replace(/app\.asar$/, 'app.asar.unpacked');
    store = new Store(app.getPath('userData'));
    const forge = new Forge(store, { helper: existsSync(helper) ? helper : null });
    const stdio = { command: process.execPath, args: [path.join(unpacked, 'src/stdio.mjs')], env: { ELECTRON_RUN_AS_NODE: '1' } };
    // /Applications/SkillTube.app/Contents/MacOS/SkillTube -> /Applications/SkillTube.app
    const bundle = app.isPackaged && process.platform === 'darwin' ? path.resolve(process.execPath, '../../..') : null;
    const updater = new Updater({ version: app.getVersion(), bundle, emit: (e) => forge.emit('event', e), quit: () => app.quit() });
    site = await serve(forge, { hooks, stdio, updater });
    if (app.isPackaged) updater.watch(() => store.settings.updates);
    writeFileSync(path.join(app.getPath('userData'), 'runtime.json'), JSON.stringify({ port: site.port, token: site.token }), { mode: 0o600 });
    session.defaultSession.setPermissionRequestHandler((_, permission, done) => done(['fullscreen', 'clipboard-sanitized-write'].includes(permission)));
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []), { role: 'fileMenu' }, { role: 'editMenu' },
      { label: 'View', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] }, { role: 'windowMenu' },
    ]));
    open();
    if (process.env.SKILLTUBE_SHOTS && !app.isPackaged) (await import('./test/shots.mjs')).default(win, forge, app);
  });
}
