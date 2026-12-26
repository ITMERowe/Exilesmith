// Local server for the build viewer. Serves web/ and answers:
//   POST /api/calc   {xml}        -> Path of Building's numbers for every skill (engine/server.lua)
// Run: node src/serve.js   then open http://127.0.0.1:8765/build-viewer.html   (127.0.0.1 only)
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..'), WEB = path.join(ROOT, 'web'), ENGINE = path.join(ROOT, 'engine'), PORT = +process.env.PORT || 8765;
// where the trade site's holds are kept across restarts (the desktop app gives its own folder)
process.env.PBV_STATE = process.env.PBV_STATE || path.join(process.env.APPDATA || require('os').homedir(), 'Exilesmith-web');
const { createEngine } = require('../upgrade-checker/src/pobengine.js');
const finder = createEngine({ log: () => {}, appPath: path.join(ROOT, 'upgrade-checker'), packaged: false });
const verdict = require('../upgrade-checker/src/core/pobverdict.js');
const { status, find, rate, judge, unanoint, tradeoff, bare, amuletId, activeBlock } = require('./find.js');
const { rank, anointNames } = require('./anoint.js');
// the finder engine holds one build at a time: one request uses it from load to verdict before the next
let turn = Promise.resolve();
const inTurn = (job) => { const r = turn.then(job); turn = r.catch(() => {}); return r; };
const SLOTS = ['Weapon 1', 'Weapon 2', 'Helmet', 'Body Armour', 'Gloves', 'Boots', 'Belt', 'Amulet', 'Ring 1', 'Ring 2'];

// which of your slots an item class is tried in (both ring slots; a one-hander in either hand)
const ITEM_SLOTS = [[/^Helmets?$/i, ['Helmet']], [/^Body Armours?$/i, ['Body Armour']], [/^Gloves$/i, ['Gloves']], [/^Boots$/i, ['Boots']], [/^Belts?$/i, ['Belt']], [/^Amulets?$/i, ['Amulet']], [/^Jewels?$/i, ['Jewel']],
  [/^Rings?$/i, ['Ring 1', 'Ring 2']], [/^(Shields?|Foci|Focus|Quivers?|Bucklers?)$/i, ['Weapon 2']], [/(Wands?|Sceptres?|Daggers?|Claws?|One Hand|Spears?|Flails?)/i, ['Weapon 1', 'Weapon 2']], [/(Bows?|Staves|Staff|Two Hand|Crossbows?|Talismans?)/i, ['Weapon 1']]];

// Way of the Stonefist rewrites the gloves before Path of Building sees the build
const stone = require('./stonefist.js'), worn = (xml) => stone.convertBuild(xml);

// reopening on the same build needs no engine at all
const lastCalc = require('./calccache.js')(process.env.PBV_STATE && path.join(process.env.PBV_STATE, 'last-calc.json'), ENGINE);

// calc engine: one persistent PoB process speaking JSON lines (engine/server.lua)
let calc = null, calcBuf = '', calcWait = null, calcErr = '', chain = Promise.resolve();
const settle = (r) => { const w = calcWait; calcWait = null; if (w) w(r); };
function calcProc() {
  if (calc && calc.exitCode === null && !calc.killed) return calc;
  calcBuf = calcErr = '';
  // paths relative to the working directory: Lua opens files with ANSI paths, which breaks on Windows user names outside the system code page
  const cwd = path.join(ENGINE, 'pob'), rel = (...p) => path.relative(cwd, path.join(ENGINE, ...p));
  const p = calc = spawn(path.join(ENGINE, 'host', 'pobhost.exe'), [rel('server.lua')], {
    cwd, windowsHide: true,
    env: { ...process.env, ENGINE_DIR: rel().replace(/\\/g, '/'), HOST_DIR: rel('host') },
  });
  calc.stderr.on('data', (c) => { calcErr = (calcErr + c).slice(-300); });
  calc.stdout.setEncoding('utf8');
  calc.stdout.on('data', (c) => {
    calcBuf += c; let i;
    while ((i = calcBuf.indexOf('\n')) >= 0) {
      const line = calcBuf.slice(0, i); calcBuf = calcBuf.slice(i + 1);
      if (line.startsWith('@@')) settle(JSON.parse(line.slice(2)));
    }
  });
  // a missing or blocked engine must answer the request, not take the app down or leave it waiting
  const gone = (why) => { if (calc !== p) return; calc = null; settle({ ok: false, error: `The calculation engine stopped. ${why || calcErr}`.trim() }); };
  p.on('exit', () => gone()); p.on('error', (e) => gone(e.message)); p.stdin.on('error', () => {});
  return calc;
}
// the build as it is with one weapon set in hand and that set's skill as the main one
function inSet(xml, s) {
  const out = xml.replace(/(<ItemSet\b[^<>]*?)(\s+(?:weaponSet|useSecondWeaponSet)="[^"<>]*")?(\s*\/?>)/g, `$1 weaponSet="${s.set}"$3`)
    .replace(/(<Build\b[^<>]*?\bmainSocketGroup=")\d+/, `$1${s.group}`);
  // groups are numbered within the skill set in use
  const [from, to] = activeBlock(out, 'SkillSet', 'Skills', 'activeSkillSet');
  let n = 0;
  return out.slice(0, from) + out.slice(from, to).replace(/<Skill [^<>]*>/g, (tag) => (++n === s.group ? tag.replace(/\bmainActiveSkill="[^"]*"/, `mainActiveSkill="${s.active}"`) : tag)) + out.slice(to);
}

// one request to the engine at a time; one that takes three minutes is stuck, so the engine is restarted
const ask = (req) => {
  const r = chain.then(() => new Promise((res) => {
    const p = calcProc(), timer = setTimeout(() => p.kill(), 180000);
    calcWait = (r) => { clearTimeout(timer); res(r); };
    p.stdin.write(JSON.stringify(req) + '\n');
  }));
  chain = r.catch(() => {});
  return r;
};

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon', '.svg': 'image/svg+xml', '.css': 'text/css' };
const send = (res, code, body, type = 'application/json') => { res.writeHead(code, { 'Content-Type': type }); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
const readBody = (req) => new Promise((ok, no) => { let n = 0; const b = []; req.on('data', (c) => { n += c.length; if (n > 20e6) { no(new Error('too large')); req.destroy(); } else b.push(c); }); req.on('end', () => ok(Buffer.concat(b).toString())); });

// both engines hold hundreds of MB and keep nothing a later request needs: let them go after 5 idle minutes
const ENGINE_URL = /^\/api\/(calc|gems|tree|why|verdict|find|anoint|rate)$/;
let busy = 0, rest = null;
function engineUse(res) {
  clearTimeout(rest); busy++;
  res.on('close', () => {
    if (--busy) return;
    // in turn behind the running job, which outlives a page that stopped waiting
    rest = setTimeout(() => { chain.then(() => { if (!busy && calc) calc.kill(); }); turn.then(() => { if (!busy) finder.stop(); }); }, 5 * 60000);
    rest.unref();
  });
}

// only this app's own page may call: any website can reach 127.0.0.1 from the browser
const ours = (req) => [`127.0.0.1:${PORT}`, `localhost:${PORT}`].includes(req.headers.host) && (!req.headers.origin || req.headers.origin === `http://${req.headers.host}`);

module.exports = http.createServer(async (req, res) => {
  try {
    if (!ours(req)) return send(res, 403, 'Forbidden', 'text/plain');
    if (ENGINE_URL.test(req.url)) engineUse(res);
    if (req.method === 'POST' && req.url === '/api/calc') {
      const xml = worn(JSON.parse(await readBody(req)).xml);
      return send(res, 200, await lastCalc(xml, () => ask({ cmd: 'load', xml })));
    }
    if (req.method === 'POST' && req.url === '/api/gems') {
      const { xml, group } = JSON.parse(await readBody(req));
      return send(res, 200, await ask({ cmd: 'gems', xml: worn(xml), group: Number(group) }));
    }
    if (req.method === 'POST' && req.url === '/api/tree') {
      const { xml, respec, set } = JSON.parse(await readBody(req));
      return send(res, 200, await ask({ cmd: 'tree', xml: worn(xml), respec: !!respec, set: Number(set) }));
    }
    if (req.method === 'POST' && req.url === '/api/why') {
      const { xml, add, set } = JSON.parse(await readBody(req));
      return send(res, 200, await ask({ cmd: 'why', xml: worn(xml), add: [].concat(add).map(Number), set: Number(set) || undefined }));
    }
    if (req.method === 'POST' && req.url === '/api/verdict') {
      let { xml, item } = JSON.parse(await readBody(req));
      const cls = (String(item).match(/^Item Class:\s*(.+)$/im) || [])[1] || '';
      const slots = ITEM_SLOTS.find(([re]) => re.test(cls));
      if (!slots) return send(res, 200, { ok: false, error: cls ? `Can't compare "${cls}" yet.` : 'Paste the item as copied in game (Ctrl+C over it), including the Item Class line.' });
      xml = worn(xml);
      if (slots[1][0] === 'Gloves' && stone.has(xml)) item = stone.convertItem(String(item));
      // anointments move to whatever amulet you buy, so both are compared without
      const amulet = slots[1][0] === 'Amulet';
      if (amulet) { xml = bare(xml); item = unanoint(String(item)); }
      // a jewel goes in any allocated socket of the passive tree: every one is tried
      if (slots[1][0] === 'Jewel') {
        const [info, [r]] = await inTurn(async () => [await finder.loadBuild(xml), await finder.evalItems([{ slot: 'Jewel', text: item }])]);
        if (!r || !r.ok) return send(res, 200, { ok: false, error: (r && r.error) || 'Path of Building could not read this item.' });
        const ci = verdict.hasCI(info.stats);
        return send(res, 200, { ok: true, results: r.multi.map((m) => ({ slot: m.slot, label: m.label, ...judge(r.before, m.after, { ignoreChaos: ci }) })).map(tradeoff).sort((a, b) => b.score - a.score) });
      }
      // a weapon is tried in every set that already uses its type, each with that set's skill and passives
      const found = slots[1][0].startsWith('Weapon') ? (await ask({ cmd: 'sets', xml, item })).sets : null;
      const sets = Array.isArray(found) && found.length ? found : [null];
      const all = [];
      let out = [];
      for (const s of sets) {
        const names = slots[1].map((slot) => slot + (s ? s.suffix : ''));
        const [info, res] = await inTurn(async () => [await finder.loadBuild(s ? inSet(xml, s) : xml), await finder.evalItems(names.map((slot) => ({ slot, text: item })))]);
        const ci = verdict.hasCI(info.stats);
        out = res;
        // every slot it fits, best first: the player decides which one to give up
        all.push(...res.map((r, i) => r && r.ok ? { slot: names[i], skill: s && s.skill, bare: amulet, ...judge(r.before, r.after, { ignoreChaos: ci }) } : null)
          .filter(Boolean).map(tradeoff).sort((a, b) => b.score - a.score));
      }
      return send(res, 200, all.length ? { ok: true, results: all } : { ok: false, error: (out.find((r) => r && r.error) || {}).error || 'Path of Building could not read this item.' });
    }
    if (req.method === 'POST' && req.url === '/api/find') {
      const { xml, slot, filters, stream } = JSON.parse(await readBody(req));
      const m = String(slot).match(/^(Weapon [12])( Swap| Set 3)$/);
      if (!SLOTS.includes(m ? m[1] : slot) && !/^Jewel \d+$/.test(slot)) return send(res, 200, { ok: false, error: 'No search for that slot.' });
      // a weapon is judged in its own set, with that set's skill and passives
      let build = worn(xml);
      if (/^Weapon/.test(slot)) {
        const s = await ask({ cmd: 'pick', xml: build, set: m ? (m[2] === ' Swap' ? 2 : 3) : 1 });
        if (!s.ok) return send(res, 200, s);
        build = inSet(build, s);
      }
      if (stream) { // matches go to the page as they are read, one JSON line each, then the whole answer as the last line
        res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
        const line = (o) => res.write(JSON.stringify(o) + '\n');
        line({ done: await inTurn(() => find(finder, build, slot, { ...(filters || {}), progress: (fresh) => line({ fresh }) })).catch((e) => ({ ok: false, error: String(e.message || e) })) });
        return res.end();
      }
      return send(res, 200, await inTurn(() => find(finder, build, slot, filters || {})));
    }
    // one slot's room for improvement; no trade searches
    if (req.method === 'POST' && req.url === '/api/rate') {
      const { xml, slot } = JSON.parse(await readBody(req));
      const m = String(slot).match(/^(Weapon [12])( Swap| Set 3)$/);
      if (!SLOTS.includes(m ? m[1] : slot)) return send(res, 200, { ok: false, error: 'No rating for that slot.' });
      let build = worn(xml);
      if (/^Weapon/.test(slot)) {
        const s = await ask({ cmd: 'pick', xml: build, set: m ? (m[2] === ' Swap' ? 2 : 3) : 1 });
        if (!s.ok) return send(res, 200, s);
        build = inSet(build, s);
      }
      return send(res, 200, await inTurn(() => rate(finder, build, slot)).catch((e) => ({ ok: false, error: String(e.message || e) })));
    }
    // every notable tried as the amulet's anointment, against the one it has now
    if (req.method === 'POST' && req.url === '/api/anoint') {
      const { xml, set } = JSON.parse(await readBody(req));
      const r = await ask({ cmd: 'anoint', xml: bare(worn(xml)), set: Number(set) || undefined });
      if (!r.ok) return send(res, 200, r);
      return send(res, 200, { ...rank(r, anointNames(xml)), noAmulet: !amuletId(xml) });
    }
    if (req.url === '/api/update') {
      const pkg = require('../package.json'), u = await require('./update.js').findUpdate(pkg.version, pkg.hotfix);
      return send(res, 200, { ok: u !== undefined, update: u ? { version: u.version, url: u.url } : null });
    }
    if (req.url === '/api/trade') return send(res, 200, status()); // what a running search is waiting for
    if (req.url === '/api/ping') return send(res, 200, { ok: true, version: require('../package.json').version });
    // static files, kept inside web/
    const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'build-viewer.html';
    const file = path.resolve(WEB, rel);
    if (!file.startsWith(WEB + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(res, 404, 'Not found', 'text/plain');
    send(res, 200, fs.readFileSync(file), TYPES[path.extname(file)] || 'application/octet-stream');
  } catch (e) { send(res, 200, { ok: false, error: String(e.message || e) }); }
}).listen(PORT, '127.0.0.1', () => console.log(`Build viewer: http://127.0.0.1:${PORT}/build-viewer.html  (Ctrl+C to stop)`));
process.on('exit', () => { try { calc && calc.kill(); finder.stop(); } catch (_) {} });
process.on('SIGINT', () => process.exit(0));
