// Exilesmith as a desktop app: the same local server as the web version, shown in its own window.
'use strict';
const { app, BrowserWindow, dialog, shell } = require('electron');
const fs = require('fs'), path = require('path'), { execFileSync, spawn } = require('child_process');
const { findUpdate, download } = require('./update.js');
const ROOT = path.join(__dirname, '..');
const PORT = 8766; // fixed, so the saved build survives restarts; not the web version's 8765

const missing = () => ['engine/host/pobhost.exe', 'engine/host/lua51.dll', 'engine/host/vcruntime140.dll', 'engine/pob/Launch.lua', 'upgrade-checker/src/pobengine.js', 'upgrade-checker/vendor/pob/src/Launch.lua']
  .filter((f) => !fs.existsSync(path.join(ROOT, f)));
// Path of Building was updated since its files were copied, or this app brought a newer copy
const pobVersion = (dir) => { try { return fs.readFileSync(path.join(dir, 'manifest.xml'), 'utf8').match(/<Version [^>]*number="([\d.]+)"/)[1]; } catch { return '0'; } };
const stale = () => [path.join(app.getPath('appData'), 'Path of Building Community (PoE2)'), path.join(ROOT, 'pob-bundle')]
  .some((d) => pobVersion(d).localeCompare(pobVersion(path.join(ROOT, 'engine', 'pob')), undefined, { numeric: true }) > 0);
// the app's header is the title bar: it drags the window and leaves room for the window buttons
const BAR = `html body header.top .tabs{align-self:center;margin:0;padding:0}html body header.top .tabs button{display:inline-flex;align-items:center;margin:0;padding-top:0;padding-bottom:0}
html body header.top :is(button,label.btn,input[type=text]){height:32px!important}
header.top{-webkit-app-region:drag;box-sizing:border-box;min-height:45px;padding-top:4px!important;padding-bottom:4px!important;padding-right:calc(100vw - env(titlebar-area-width, 100vw) + 12px)!important}
header.top :is(button,input,label,a,select){-webkit-app-region:no-drag!important}`;
// title bar colours per theme (the header's background and text in web/build-viewer.html)
const BARS = { dark: ['#191918', '#e7e5e0'], light: ['#fbf9f5', '#23201a'] };
const fail = (text) => { dialog.showErrorBox('Exilesmith', text); app.quit(); };

// portable copy: keep the saved build beside the program
if (fs.existsSync(path.join(ROOT, 'portable'))) app.setPath('userData', path.join(path.dirname(process.execPath), 'data'));

// runs inside the page, so the card wears the app's own colours and buttons; true when `yes` is pressed
function card(title, detail, yes, no) {
  document.getElementById('upd')?.remove();
  const d = document.createElement('dialog');
  d.id = 'upd';
  d.setAttribute('aria-labelledby', 'updh');
  d.innerHTML = `<style>#upd{box-sizing:border-box;width:min(400px,calc(100vw - 32px));margin:auto;padding:22px 24px;background:var(--panel);color:var(--text);border:1px solid var(--line-hi);border-radius:var(--r);border-top:3px solid var(--accent)}
    #upd::backdrop{background:#000a}#upd h2{margin:0 0 6px;font-size:18px}#upd p{margin:0;color:var(--muted)}#upd progress{width:100%;height:6px;margin-top:14px;accent-color:var(--accent)}
    #upd .go{display:flex;justify-content:flex-end;gap:8px;margin-top:20px}#upd .go[hidden]{display:none}</style>
    <h2 id="updh"></h2><p></p><progress max="1" value="0" hidden aria-label="Downloading"></progress><div class="go"><button type="button" class="btn"></button><button type="button" class="btn primary" autofocus></button></div>`;
  d.querySelector('h2').textContent = title;
  d.querySelector('p').textContent = detail;
  const [later, ok] = d.querySelectorAll('button');
  later.textContent = no; ok.textContent = yes;
  document.body.append(d);
  d.showModal();
  return new Promise((done) => {
    later.onclick = () => d.close();
    ok.onclick = () => done(true);
    d.onclose = () => { d.remove(); done(false); };
  });
}

async function offerUpdate(win, auto) {
  const u = await findUpdate(app.getVersion(), require('../package.json').hotfix);
  if (!u || win.isDestroyed()) return;
  // a portable copy cannot be replaced by the installer, so it gets the download page
  const self = u.setup && !fs.existsSync(path.join(ROOT, 'portable'));
  const page = (js) => (win.isDestroyed() ? Promise.resolve(false) : win.webContents.executeJavaScript(js));
  const ask = (...text) => page(`(${card})(...${JSON.stringify(text)})`);
  const text = [`Exilesmith ${u.version} is available`, `You have ${app.getVersion()}.${self ? ' Updating downloads about 150 MB, then restarts the app.' : ''}`, self ? 'Update now' : 'Open download page', 'Later'];
  // at startup an installed copy updates without asking; the card is not waited for, it turns into the download progress below
  if (auto && self) ask(...text).catch(() => {});
  else if (!await ask(...text)) return;
  if (!self) { shell.openExternal(u.url); return page("document.getElementById('upd')?.close()"); }
  const setup = path.join(app.getPath('temp'), 'Exilesmith-Setup.exe');
  try {
    await page("{const d=document.getElementById('upd');d.querySelector('p').textContent='Downloading. The app restarts when it is done.';d.querySelector('.go').hidden=true;d.querySelector('progress').hidden=false;d.oncancel=(e)=>e.preventDefault()};0"); // ends in 0: a function handed back cannot be copied
    let shown = 0;
    await download(u.setup, setup, (p) => {
      if (win.isDestroyed() || p - shown < 0.01) return;
      shown = p;
      win.setProgressBar(p);
      page(`document.querySelector('#upd progress').value=${p}`);
    });
    spawn(setup, ['/update', path.dirname(process.execPath)], { detached: true, stdio: 'ignore' }).unref();
    app.quit();
  } catch (e) {
    if (win.isDestroyed()) return;
    win.setProgressBar(-1);
    if (await ask('The update did not work', e.message, 'Open download page', 'Close')) { shell.openExternal(u.url); page("document.getElementById('upd')?.close()"); }
  }
}

function open() {
  // first run of a portable copy, or there are newer Path of Building files to take
  if (missing().length || stale()) try { execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'setup.ps1')], { windowsHide: true }); } catch (_) {}
  if (missing().length) return fail('Setup did not finish. Install Exilesmith again.\n\nMissing: ' + missing().join(', '));
  process.env.PORT = PORT;
  process.env.PBV_STATE = app.getPath('userData'); // where the trade site's holds are kept across restarts
  const server = require('./serve.js');
  server.on('error', (e) => fail(`Could not start: ${e.message}`));
  server.on('listening', () => {
    const win = new BrowserWindow({ icon: path.join(ROOT, 'web', 'icon.ico'), width: 1600, height: 950, minWidth: 832, autoHideMenuBar: true, backgroundColor: '#141413',
      titleBarStyle: 'hidden', titleBarOverlay: { color: '#191918', symbolColor: '#e7e5e0', height: 44 } });
    win.webContents.on('dom-ready', () => win.webContents.insertCSS(BAR));
    // below 1280 wide everything shrinks together, title bar buttons included, instead of the layout breaking
    const fit = () => {
      const z = Math.min(1, Math.max(0.65, win.getContentBounds().width / 1280));
      win.webContents.setZoomFactor(z);
      win.setTitleBarOverlay({ height: Math.round(44 * z) });
    };
    win.on('resize', fit);
    win.webContents.on('dom-ready', fit);
    const home = `http://127.0.0.1:${PORT}/`;
    // trade and wiki links belong in the real browser
    const outside = (url) => { if (/^https:\/\//.test(url)) shell.openExternal(url); };
    // the Settings page asks for the update card by "opening" this address
    let offering = false;
    const offer = (auto) => { if (!offering) { offering = true; offerUpdate(win, auto === true).finally(() => { offering = false; }); } };
    win.webContents.setWindowOpenHandler(({ url }) => { const bar = BARS[url.replace('exilesmith:theme/', '')]; if (bar) win.setTitleBarOverlay({ color: bar[0], symbolColor: bar[1] }); else if (url === 'exilesmith:update') offer(); else outside(url); return { action: 'deny' }; });
    win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(home)) { e.preventDefault(); outside(url); } });
    win.loadURL(home + 'build-viewer.html').then(() => offer(true));
  });
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { w.restore(); w.focus(); } });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(open);
}
