// Local server for the build viewer. Serves web/ and answers:
//   POST /api/calc   {xml}        -> Path of Building's numbers for every skill (engine/server.lua)
// Run: node src/serve.js   then open http://127.0.0.1:8765/build-viewer.html   (127.0.0.1 only)
'use strict';
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..'), WEB = path.join(ROOT, 'web'), ENGINE = path.join(ROOT, 'engine'), PORT = +process.env.PORT || 8765;
// where the trade site's holds are kept across restarts (the desktop app gives its own folder)
process.env.PBV_STATE = process.env.PBV_STATE || path.join(process.env.APPDATA || os.homedir(), 'Exilesmith-web');
const { createEngine } = require('../upgrade-checker/src/pobengine.js');
const verdict = require('../upgrade-checker/src/core/pobverdict.js');
const { squireNear, fullRage, status, find, rate, judge, unanoint, tradeoff, bare, amuletId, activeBlock } = require('./find.js');
const { rank, anointNames } = require('./anoint.js');
const pool = require('./pool.js');
const SLOTS = ['Weapon 1', 'Weapon 2', 'Helmet', 'Body Armour', 'Gloves', 'Boots', 'Belt', 'Amulet', 'Ring 1', 'Ring 2'];

// which of your slots an item class is tried in (both ring slots; a one-hander in either hand)
const ITEM_SLOTS = [[/^Helmets?$/i, ['Helmet']], [/^Body Armours?$/i, ['Body Armour']], [/^Gloves$/i, ['Gloves']], [/^Boots$/i, ['Boots']], [/^Belts?$/i, ['Belt']], [/^Amulets?$/i, ['Amulet']], [/^Jewels?$/i, ['Jewel']],
  [/^Rings?$/i, ['Ring 1', 'Ring 2']], [/^(Shields?|Foci|Focus|Quivers?|Bucklers?)$/i, ['Weapon 2']], [/(Wands?|Sceptres?|Daggers?|Claws?|One Hand|Spears?|Flails?)/i, ['Weapon 1', 'Weapon 2']], [/(Bows?|Staves|Staff|Two Hand|Crossbows?|Talismans?)/i, ['Weapon 1']]];

// what Path of Building has to be told first: Way of the Stonefist rewrites the gloves, and the Squire is an ally near you
const stone = require('./stonefist.js'), worn = (xml) => fullRage(squireNear(stone.convertBuild(xml)));

// reopening on the same build needs no engine at all: every answer about it is kept, until the code or data behind them changes
const keep = require('./calccache.js')(path.join(process.env.PBV_STATE, 'last-calc.json'), [
  'engine/server.lua', 'engine/pob/manifest.xml', 'upgrade-checker/pob/server.lua', 'src/serve.js', 'src/find.js', 'src/obtainable.js', 'src/stonefist.js', 'web/mods.js', 'web/tiers.js'].map((f) => path.join(ROOT, f)));
const kept = (req) => keep(req.xml, JSON.stringify({ ...req, xml: undefined }), () => ask(req));

// calc engine: a persistent PoB process speaking JSON lines (engine/server.lua)
function calcEngine() {
  let calc = null, buf = '', wait = null, err = '';
  const settle = (r) => { const w = wait; wait = null; if (w) w(r); };
  function proc() {
    if (calc && calc.exitCode === null && !calc.killed) return calc;
    buf = err = '';
    // paths relative to the working directory: Lua opens files with ANSI paths, which breaks on Windows user names outside the system code page
    const cwd = path.join(ENGINE, 'pob'), rel = (...p) => path.relative(cwd, path.join(ENGINE, ...p));
    const p = calc = spawn(path.join(ENGINE, 'host', 'pobhost.exe'), [rel('server.lua')], {
      cwd, windowsHide: true,
      env: { ...process.env, ENGINE_DIR: rel().replace(/\\/g, '/'), HOST_DIR: rel('host') },
    });
    p.stderr.on('data', (c) => { err = (err + c).slice(-300); });
    p.stdout.setEncoding('utf8');
    p.stdout.on('data', (c) => {
      if (calc !== p) return;
      buf += c; let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        if (line.startsWith('@@')) settle(JSON.parse(line.slice(2)));
      }
    });
    // a missing or blocked engine must answer the request, not take the app down or leave it waiting
    const gone = (why) => { if (calc !== p) return; calc = null; settle({ ok: false, error: `The calculation engine stopped. ${why || err}`.trim() }); };
    p.on('exit', () => gone()); p.on('error', (e) => gone(e.message)); p.stdin.on('error', () => {});
    return p;
  }
  return {
    stop: () => { if (calc) calc.kill(); },
    // one that takes three minutes is stuck, so the engine is restarted
    ask: (req) => new Promise((res) => {
      const p = proc(), timer = setTimeout(() => p.kill(), 180000);
      wait = (r) => { clearTimeout(timer); res(r); };
      p.stdin.write(JSON.stringify(req) + '\n');
    }),
  };
}
const calcs = [calcEngine(), calcEngine()], calcJob = pool(calcs), ask = (req) => calcJob((e) => e.ask(req));

// the finder engine holds one build at a time: one request uses it from load to verdict before the next.
// Trying items leaves the build as it was, so the build it already holds is not loaded again.
function finderEngine() {
  const engine = createEngine({ log: () => {}, appPath: path.join(ROOT, 'upgrade-checker'), packaged: false }), load = engine.loadBuild;
  let held = null;
  engine.loadBuild = (xml) => {
    if (held && held.xml === xml) return held.info;
    const mine = held = { xml, info: load(xml) };
    mine.info.catch(() => { if (held === mine) held = null; });
    return mine.info;
  };
  return engine;
}
const finders = [finderEngine(), finderEngine()], inTurn = pool(finders);
// the build as it is with one weapon set in hand and that set's skill as the main one
function inSet(xml, s) {
  const out = xml.replace(/(<ItemSet\b[^<>]*?)(\s+(?:weaponSet|useSecondWeaponSet)="[^"<>]*")?(\s*\/?>)/g, `$1 weaponSet="${s.set}"$3`)
    .replace(/(<Build\b[^<>]*?\bmainSocketGroup=")\d+/, `$1${s.group}`);
  // groups are numbered within the skill set in use
  const [from, to] = activeBlock(out, 'SkillSet', 'Skills', 'activeSkillSet');
  let n = 0;
  return out.slice(0, from) + out.slice(from, to).replace(/<Skill [^<>]*>/g, (tag) => (++n === s.group ? tag.replace(/\bmainActiveSkill="[^"]*"/, `mainActiveSkill="${s.active}"`) : tag)) + out.slice(to);
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon', '.svg': 'image/svg+xml', '.css': 'text/css' };
const send = (res, code, body, type = 'application/json') => { res.writeHead(code, { 'Content-Type': type }); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
const readBody = (req) => new Promise((ok, no) => { let n = 0; const b = []; req.on('data', (c) => { n += c.length; if (n > 20e6) { no(new Error('too large')); req.destroy(); } else b.push(c); }); req.on('end', () => ok(Buffer.concat(b).toString())); });

// both engines hold hundreds of MB and keep nothing a later request needs: let them go after 5 idle minutes
const ENGINE_URL = /^\/api\/(calc|gems|tree|spirit|why|verdict|find|anoint|rate)$/;
let busy = 0, rest = null;
function engineUse(res) {
  clearTimeout(rest); busy++;
  res.on('close', () => {
    if (--busy) return;
    // in turn behind the running job, which outlives a page that stopped waiting
    rest = setTimeout(() => { for (const run of [calcJob, inTurn]) run((e) => { if (!busy) e.stop(); }, true); }, 5 * 60000);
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
      return send(res, 200, await keep(xml, 'load', () => {
        inTurn((e) => e.loadBuild(xml)).catch(() => {}); // rating the gear comes next: its engine gets ready meanwhile
        return ask({ cmd: 'load', xml });
      }));
    }
    if (req.method === 'POST' && req.url === '/api/gems') {
      const { xml, group } = JSON.parse(await readBody(req));
      return send(res, 200, await kept({ cmd: 'gems', xml: worn(xml), group: Number(group) }));
    }
    if (req.method === 'POST' && req.url === '/api/spirit') {
      const { xml, set } = JSON.parse(await readBody(req));
      return send(res, 200, await kept({ cmd: 'spirit', xml: worn(xml), set: Number(set) }));
    }
    if (req.method === 'POST' && req.url === '/api/tree') {
      const { xml, respec, set } = JSON.parse(await readBody(req));
      return send(res, 200, await kept({ cmd: 'tree', xml: worn(xml), respec: !!respec, set: Number(set) }));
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
        const [info, [r]] = await inTurn(async (finder) => [await finder.loadBuild(xml), await finder.evalItems([{ slot: 'Jewel', text: item }])]);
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
        const [info, res] = await inTurn(async (finder) => [await finder.loadBuild(s ? inSet(xml, s) : xml), await finder.evalItems(names.map((slot) => ({ slot, text: item })))]);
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
        const s = await kept({ cmd: 'pick', xml: build, set: m ? (m[2] === ' Swap' ? 2 : 3) : 1 });
        if (!s.ok) return send(res, 200, s);
        build = inSet(build, s);
      }
      if (stream) { // matches go to the page as they are read, one JSON line each, then the whole answer as the last line
        res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
        const line = (o) => res.write(JSON.stringify(o) + '\n');
        line({ done: await inTurn((finder) => find(finder, build, slot, { ...(filters || {}), progress: (fresh) => line({ fresh }) }), true).catch((e) => ({ ok: false, error: String(e.message || e) })) });
        return res.end();
      }
      return send(res, 200, await inTurn((finder) => find(finder, build, slot, filters || {}), true));
    }
    // one slot's room for improvement; no trade searches
    if (req.method === 'POST' && req.url === '/api/rate') {
      const { xml, slot } = JSON.parse(await readBody(req));
      const m = String(slot).match(/^(Weapon [12])( Swap| Set 3)$/);
      if (!SLOTS.includes(m ? m[1] : slot)) return send(res, 200, { ok: false, error: 'No rating for that slot.' });
      let build = worn(xml);
      if (/^Weapon/.test(slot)) {
        const s = await kept({ cmd: 'pick', xml: build, set: m ? (m[2] === ' Swap' ? 2 : 3) : 1 });
        if (!s.ok) return send(res, 200, s);
        build = inSet(build, s);
      }
      return send(res, 200, await keep(build, 'rate ' + slot, () => inTurn((finder) => rate(finder, build, slot))).catch((e) => ({ ok: false, error: String(e.message || e) })));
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
process.on('exit', () => { for (const e of [...calcs, ...finders]) try { e.stop(); } catch (_) {} });
process.on('SIGINT', () => process.exit(0));
