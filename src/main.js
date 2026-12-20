// Exilesmith as a desktop app: the same local server as the web version, shown in its own window.
'use strict';
const { app, BrowserWindow, dialog, shell } = require('electron');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = 8766; // fixed, so the saved build survives restarts; not the web version's 8765

const missing = () => ['engine/host/pobhost.exe', 'engine/host/lua51.dll', 'engine/pob/Launch.lua', 'upgrade-checker/src/pobengine.js', 'upgrade-checker/vendor/pob/src/Launch.lua']
  .filter((f) => !fs.existsSync(path.join(ROOT, f)));
// the app's header is the title bar: it drags the window and leaves room for the window buttons
const BAR = `header.top{-webkit-app-region:drag;min-height:60px;padding-right:calc(100vw - env(titlebar-area-width, 100vw) + 12px)!important}
header.top :is(button,input,label,a,select){-webkit-app-region:no-drag!important}`;
const fail = (text) => { dialog.showErrorBox('Exilesmith', text); app.quit(); };

// portable copy: keep the saved build beside the program
if (fs.existsSync(path.join(ROOT, 'portable'))) app.setPath('userData', path.join(path.dirname(process.execPath), 'data'));

function open() {
  // first run of a portable copy, or Path of Building was installed after the app
  if (missing().length) try { execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'setup.ps1')], { windowsHide: true }); } catch (_) {}
  if (missing().length) return fail('Setup is not complete. Install Path of Building (PoE2), then start Exilesmith again.\n\nMissing: ' + missing().join(', '));
  process.env.PORT = PORT;
  const server = require('./serve.js');
  server.on('error', (e) => fail(`Could not start: ${e.message}`));
  server.on('listening', () => {
    const win = new BrowserWindow({ width: 1600, height: 950, autoHideMenuBar: true, backgroundColor: '#141413',
      titleBarStyle: 'hidden', titleBarOverlay: { color: '#191918', symbolColor: '#e7e5e0', height: 60 } });
    win.webContents.on('dom-ready', () => win.webContents.insertCSS(BAR));
    const home = `http://127.0.0.1:${PORT}/`;
    // trade and wiki links belong in the real browser
    const outside = (url) => { if (/^https:\/\//.test(url)) shell.openExternal(url); };
    win.webContents.setWindowOpenHandler(({ url }) => { outside(url); return { action: 'deny' }; });
    win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(home)) { e.preventDefault(); outside(url); } });
    win.loadURL(home + 'build-viewer.html');
  });
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { w.restore(); w.focus(); } });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(open);
}
