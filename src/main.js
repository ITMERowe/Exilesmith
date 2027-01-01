// Exilesmith as a desktop app: the same local server as the web version, shown in its own window.
'use strict';
const { app, BrowserWindow, dialog, shell } = require('electron');
const fs = require('fs'), path = require('path'), { execFile, spawn } = require('child_process'), { once } = require('events'), { promisify } = require('util');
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
  d.innerHTML = `<style>#upd{box-sizing:border-box;width:min(400px,calc(100vw - 32px));margin:auto;padding:22px 24px;background:var(--panel);color:var(--text);border:1px solid var(--line-hi);border-radius:var(--r);border-top:3px solid var(--accent);transition:opacity .2s var(--ease-out),translate .2s var(--ease-out)}@starting-style{#upd[open]{opacity:0;translate:0 8px}}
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

const latest = () => findUpdate(app.getVersion(), require('../package.json').hotfix);
// a portable copy cannot be replaced by the installer, so it gets the download page
const canInstall = (u) => u.setup && !fs.existsSync(path.join(ROOT, 'portable'));
const SETUP = path.join(app.getPath('temp'), 'Exilesmith-Setup.exe');
// the version last handed to the installer: still offered after that means it did not take, and another try at every start would never end
const TRIED = () => path.join(app.getPath('userData'), 'update-tried.txt');
const tried = () => { try { return fs.readFileSync(TRIED(), 'utf8'); } catch (_) { return ''; } };
// downloads the installer and hands over to it; it reopens the app when it is done
async function install(u, win, progress, stop) {
  let shown = 0;
  await download(u.setup, SETUP, (p) => {
    if (win.isDestroyed() || p - shown < 0.01) return;
    shown = p;
    win.setProgressBar(p);
    progress(p);
  }, stop);
  stop?.throwIfAborted();
  fs.writeFileSync(TRIED(), u.version);
  const child = spawn(SETUP, ['/update', path.dirname(process.execPath)], { detached: true, stdio: 'ignore' });
  await once(child, 'spawn'); // throws when Windows or an antivirus refuses to run it
  child.unref();
  app.quit();
}

async function offerUpdate(win) {
  const u = await latest();
  if (!u || win.isDestroyed()) return;
  const self = canInstall(u);
  const page = (js) => (win.isDestroyed() ? Promise.resolve(false) : win.webContents.executeJavaScript(js));
  const ask = (...text) => page(`(${card})(...${JSON.stringify(text)})`);
  const text = [`Exilesmith ${u.version} is available`, `You have ${app.getVersion()}.${self ? ' Updating downloads about 140 MB, then restarts the app.' : ''}`, self ? 'Update now' : 'Open download page', 'Later'];
  if (!await ask(...text)) return;
  if (!self) { shell.openExternal(u.url); return page("document.getElementById('upd')?.close()"); }
  try {
    await page("{const d=document.getElementById('upd');d.querySelector('p').textContent='Downloading. The app restarts when it is done.';d.querySelector('.go').hidden=true;d.querySelector('progress').hidden=false;d.oncancel=(e)=>e.preventDefault()};0"); // ends in 0: a function handed back cannot be copied
    await install(u, win, (p) => page(`document.querySelector('#upd progress').value=${p}`));
  } catch (e) {
    if (win.isDestroyed()) return;
    win.setProgressBar(-1);
    if (await ask('The update did not work', e.message, 'Open download page', 'Close')) { shell.openExternal(u.url); page("document.getElementById('upd')?.close()"); }
  }
}

// the small window that opens first: it updates an installed copy, then makes way for the app
async function start() {
  const up = new BrowserWindow({ icon: path.join(ROOT, 'web', 'icon.ico'), width: 360, height: 436, frame: false, resizable: false, maximizable: false, fullscreenable: false, show: false, backgroundColor: '#111110', webPreferences: { backgroundThrottling: false } });
  const say = (...text) => { if (!up.isDestroyed()) up.webContents.executeJavaScript(`say(...${JSON.stringify(text)})`).catch(() => {}); };
  const skip = new AbortController();
  up.webContents.setWindowOpenHandler(({ url }) => { if (url === 'exilesmith:skip') skip.abort(); return { action: 'deny' }; });
  await up.loadFile(path.join(__dirname, 'updater.html')).catch(() => {});
  if (up.isDestroyed()) return;
  up.setOpacity(0);
  up.show();
  // fades in like the installer's window
  for (let u = 0, t = Date.now(); u < 1 && !up.isDestroyed(); await new Promise((r) => setTimeout(r, 12))) { u = Math.min(1, (Date.now() - t) / 220); up.setOpacity(1 - (1 - u) ** 3); }
  try { fs.rmSync(SETUP, { force: true }); } catch (_) { /* still running: the next start removes it */ }
  const u = await latest();
  if (u && canInstall(u) && tried() !== u.version && !up.isDestroyed()) {
    const mb = (n) => Math.round(n / 1048576), head = `Downloading ${u.version}`;
    const show = (p) => say(head, `${mb(p * u.setup.size)} of ${mb(u.setup.size)} MB`, p);
    show(0);
    try { return await install(u, up, show, skip.signal); } catch (_) {} // skipped or failed: on to the app
    if (!up.isDestroyed()) up.setProgressBar(-1);
  }
  if (up.isDestroyed()) return; // closed by the user, which quits
  say('Starting Exilesmith', '');
  open(up, u && !skip.signal.aborted);
}

// `offerNow`: there is an update that could not be installed by itself, so the app asks
async function open(up, offerNow) {
  // first run of a portable copy, or there are newer Path of Building files to take
  if (missing().length || stale()) try { await promisify(execFile)('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'setup.ps1')], { windowsHide: true }); } catch (_) {}
  if (missing().length) return fail('Setup did not finish. Install Exilesmith again.\n\nMissing: ' + missing().join(', '));
  if (up.isDestroyed()) return;
  process.env.PORT = PORT;
  process.env.PBV_STATE = app.getPath('userData'); // where the trade site's holds are kept across restarts
  const server = require('./serve.js');
  server.on('error', (e) => fail(`Could not start: ${e.message}`));
  server.on('listening', () => {
    const win = new BrowserWindow({ icon: path.join(ROOT, 'web', 'icon.ico'), width: 1600, height: 950, minWidth: 832, show: false, autoHideMenuBar: true, backgroundColor: '#141413',
      titleBarStyle: 'hidden', titleBarOverlay: { color: '#191918', symbolColor: '#e7e5e0', height: 44 } });
    win.once('ready-to-show', async () => {
      // the spikes land first; never more than 3 seconds, whatever happens to that window
      if (!up.isDestroyed()) await Promise.race([up.webContents.executeJavaScript('settle()').catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
      if (win.isDestroyed()) return;
      win.show();
      if (!up.isDestroyed()) up.close();
    });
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
    const offer = () => { if (!offering) { offering = true; offerUpdate(win).finally(() => { offering = false; }); } };
    win.webContents.setWindowOpenHandler(({ url }) => { const bar = BARS[url.replace('exilesmith:theme/', '')]; if (bar) win.setTitleBarOverlay({ color: bar[0], symbolColor: bar[1] }); else if (url === 'exilesmith:update') offer(); else outside(url); return { action: 'deny' }; });
    win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(home)) { e.preventDefault(); outside(url); } });
    win.loadURL(home + 'build-viewer.html').then(() => { if (offerNow) offer(); });
  });
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { const w = BrowserWindow.getAllWindows().find((x) => x.isVisible()); if (w) { w.restore(); w.focus(); } });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(start);
}
