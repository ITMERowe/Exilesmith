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
const { keystones, slotText, thirdRing, normalOnly, notCounted, blockedBy, takesOff, emptied, unblocked, OFF, bigHands, dropSkills, mainGroup, swapper, lessen, NINJA, asNinja, squireNear, status, find, rate, judge, unanoint, tradeoff, bare, amuletId, activeBlock } = require('./find.js');
const { rank, anointNames, anointRoom } = require('./anoint.js');
const runes = require('./runes.js');
const pool = require('./pool.js');
const SLOTS = ['Weapon 1', 'Weapon 2', 'Helmet', 'Body Armour', 'Gloves', 'Boots', 'Belt', 'Amulet', 'Ring 1', 'Ring 2', 'Ring 3'];

// which of your slots an item class is tried in (both ring slots; a one-hander in either hand)
const ITEM_SLOTS = [[/^Helmets?$/i, ['Helmet']], [/^Body Armours?$/i, ['Body Armour']], [/^Gloves$/i, ['Gloves']], [/^Boots$/i, ['Boots']], [/^Belts?$/i, ['Belt']], [/^Amulets?$/i, ['Amulet']], [/^Jewels?$/i, ['Jewel']],
  [/^Rings?$/i, ['Ring 1', 'Ring 2']], [/^(Shields?|Foci|Focus|Quivers?|Bucklers?)$/i, ['Weapon 2']], [/(Wands?|Sceptres?|Daggers?|Claws?|One Hand|Spears?|Flails?)/i, ['Weapon 1', 'Weapon 2']], [/(Bows?|Staves|Staff|Two Hand|Crossbows?|Talismans?)/i, ['Weapon 1']]];

// what Path of Building has to be told first: Way of the Stonefist rewrites the gloves, the Squire is an ally near you, and the fight is the one poe.ninja assumes
const stone = require('./stonefist.js');
async function worn(raw) {
  const xml = bigHands(squireNear(unblocked(stone.convertBuild(raw))));
  if (NINJA.test(xml)) return xml;
  const r = await kept({ cmd: 'fight', xml });
  return r.ok ? asNinja(xml, r.on) : xml; // a build that will not load says so in the request that follows
}

const pob = require('./patch-pob.js'), unpatched = pob.patch(ROOT);
if (unpatched.length) console.warn('Path of Building was not corrected, so numbers may differ from poe.ninja:\n' + unpatched.join('\n'));
// reopening on the same build needs no engine at all: every answer about it is kept, until the code or data behind them changes
const keep = require('./calccache.js')(path.join(process.env.PBV_STATE, 'last-calc.json'), [
  'engine/server.lua', 'engine/peers.lua', 'engine/pob/manifest.xml', ...pob.FILES.map((f) => 'engine/pob/' + f),
  'upgrade-checker/pob/server.lua', 'src/serve.js', 'src/find.js', 'src/runes.js', 'src/obtainable.js', 'src/stonefist.js', 'web/mods.js', 'web/tiers.js'].map((f) => path.join(ROOT, f)));
const kept = (req) => keep(req.xml, JSON.stringify({ ...req, xml: undefined }), () => ask(req));
// both come with the load answer, which is there already for the build on the page: asking anything else would wait behind the tree advice.
const loaded = (xml) => keep(xml, 'load', () => ask({ cmd: 'load', xml }));
// what the build penetrates, by element; without an answer nothing is held back
const penOf = (xml) => loaded(xml).then((r) => r.pen, () => undefined);
// what the banners you have to plant add to your resistances, if any
const bannerOf = (xml) => loaded(xml).then((r) => r.banner, () => undefined);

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
    warm: proc,
    stop: () => { if (calc) calc.kill(); settle({ ok: false, error: 'The calculation was stopped.' }); },
    // one that takes three minutes is stuck, so the engine is restarted
    ask: (req) => new Promise((res) => {
      const p = proc(), timer = setTimeout(() => p.kill(), 180000);
      wait = (r) => { clearTimeout(timer); res(r); };
      p.stdin.write(JSON.stringify(req) + '\n');
    }),
  };
}
const calcs = [calcEngine(), calcEngine()], calcJob = pool(calcs);
// Once another build is on the page nobody waits for answers about the last one: what runs is stopped, what waits is dropped.
// Every request carries the build that was open when it came in.
// shortcut: one page at a time; a second window with another build stops the first one's work, so key this by page if the app gets more windows
const turn = new (require('async_hooks').AsyncLocalStorage)(), GONE = 'Another build was loaded.';
let open;
function opened(xml) {
  if (xml !== open) { open = xml; for (const e of calcs) if (e.busy) e.stop(); }
  turn.enterWith(open);
}
const current = () => { const mine = turn.getStore(); return () => mine === open; };
const ask = (req) => { const live = current(); return calcJob((e) => (live() ? e.ask(req) : { ok: false, error: GONE }), false, ['load', 'fight', 'pick'].includes(req.cmd)); };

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
const finders = [finderEngine(), finderEngine()], findJob = pool(finders);
const inTurn = (job, first) => { const live = current(); return findJob((e) => { if (!live()) throw new Error(GONE); return job(e); }, first); };
// the build as it is with one weapon set in hand and that set's skill as the main one
function inSet(xml, s) {
  const out = xml.replace(/(<ItemSet\b[^<>]*?)(\s+(?:weaponSet|useSecondWeaponSet)="[^"<>]*")?(\s*\/?>)/g, `$1 weaponSet="${s.set}"$3`)
    .replace(/(<Build\b[^<>]*?\bmainSocketGroup=")\d+/, `$1${s.group}`);
  // groups are numbered within the skill set in use
  const [from, to] = activeBlock(out, 'SkillSet', 'Skills', 'activeSkillSet');
  let n = 0;
  return out.slice(0, from) + out.slice(from, to).replace(/<Skill [^<>]*>/g, (tag) => (++n === s.group ? tag.replace(/\bmainActiveSkill="[^"]*"/, `mainActiveSkill="${s.active}"`) : tag)) + out.slice(to);
}

// what replacing the item in a slot takes away: the skills it gives. The build without them is judged by the same main
// skill, or by the strongest one left if the main skill itself leaves.
// shortcut: that skill is counted with the supports it has now, not with the ones the lost skill frees; move them once swaps are planned as a whole
async function lossOf(xml, slot, set) {
  const drop = dropSkills(xml, slot);
  if (!drop) return null;
  const dps = (s) => (s.out && s.out.CombinedDPS) || 0;
  const now = await loaded(await worn(xml));
  if (!now.ok) return null;
  const top = Math.max(1, ...now.skills.map(dps)), main = now.skills.find((s) => s.group === now.main);
  const lost = drop.names.map((name) => { const s = now.skills.find((x) => x.name === name), d = s ? dps(s) : 0; return { name, dps: d, share: d / top, main: drop.lostMain && (drop.names.length === 1 || main?.name === name) }; });
  if (!drop.lostMain) return { xml: await worn(drop.xml), unique: drop.unique, lost };
  const left = await loaded(await worn(drop.xml));
  if (!left.ok) return null;
  const tags = drop.xml.slice(...activeBlock(drop.xml, 'SkillSet', 'Skills', 'activeSkillSet')).match(/<Skill\b[^<>]*>/g) || [];
  const basic = (s) => /source="Default Attack"/.test(tags[s.inFile - 1] || 'source="Default Attack"');
  const best = left.skills.filter((s) => dps(s) > 0 && !(tags[s.inFile - 1] || '').includes(`set${set || 1}="false"`)).sort((a, b) => basic(a) - basic(b) || dps(b) - dps(a))[0];
  return { xml: await worn(best ? mainGroup(drop.xml, best.inFile || best.group) : drop.xml), unique: drop.unique, lost, into: best && best.name };
}

const SMITH = { ok: false, error: 'You can\'t wear this: Smith\'s Masterwork only allows a Normal body armour.' };
const blockedError = (by, slot) => ({ ok: false, blocked: by, error: `${by} stops you wearing ${slot === 'Body Armour' ? 'a body armour' : 'another ring'}. Take it off first.` });
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon', '.svg': 'image/svg+xml', '.css': 'text/css' };
const send = (res, code, body, type = 'application/json') => { res.writeHead(code, { 'Content-Type': type }); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
const readBody = (req) => new Promise((ok, no) => { let n = 0; const b = []; req.on('data', (c) => { n += c.length; if (n > 20e6) { no(new Error('too large')); req.destroy(); } else b.push(c); }); req.on('end', () => ok(Buffer.concat(b).toString())); });

// both engines hold hundreds of MB and keep nothing a later request needs: let them go after 5 idle minutes
const ENGINE_URL = /^\/api\/(calc|gems|tree|spirit|why|verdict|find|anoint|rate|runes|warm)$/;
let busy = 0, rest = null;
function engineUse(res) {
  clearTimeout(rest); busy++;
  res.on('close', () => {
    if (--busy) return;
    // in turn behind the running job, which outlives a page that stopped waiting
    rest = setTimeout(() => { for (const run of [calcJob, findJob]) run((e) => { if (!busy) e.stop(); }, true); }, 5 * 60000);
    rest.unref();
  });
}

// only this app's own page may call: any website can reach 127.0.0.1 from the browser
const ours = (req) => [`127.0.0.1:${PORT}`, `localhost:${PORT}`].includes(req.headers.host) && (!req.headers.origin || req.headers.origin === `http://${req.headers.host}`);

module.exports = http.createServer(async (req, res) => {
  try {
    if (!ours(req)) return send(res, 403, 'Forbidden', 'text/plain');
    if (ENGINE_URL.test(req.url)) engineUse(res);
    turn.enterWith(open);
    // a build is about to be pasted: the engines need 3 to 4 seconds to start
    if (req.method === 'POST' && req.url === '/api/warm') { calcs[0].warm(); finders[0].start().catch(() => {}); return send(res, 200, { ok: true }); }
    if (req.method === 'POST' && req.url === '/api/calc') {
      const raw = JSON.parse(await readBody(req)).xml;
      opened(raw);
      const xml = await worn(raw);
      return send(res, 200, await keep(xml, 'load', () => {
        inTurn((e) => e.loadBuild(xml)).catch(() => {}); // rating the gear comes next: its engine gets ready meanwhile
        return ask({ cmd: 'load', xml });
      }));
    }
    if (req.method === 'POST' && req.url === '/api/gems') {
      const { xml, group } = JSON.parse(await readBody(req));
      return send(res, 200, await kept({ cmd: 'gems', xml: await worn(xml), group: Number(group) }));
    }
    if (req.method === 'POST' && req.url === '/api/spirit') {
      const { xml, set } = JSON.parse(await readBody(req));
      return send(res, 200, await kept({ cmd: 'spirit', xml: await worn(xml), set: Number(set) }));
    }
    if (req.method === 'POST' && req.url === '/api/tree') {
      const { xml, respec, set } = JSON.parse(await readBody(req));
      return send(res, 200, await kept({ cmd: 'tree', xml: await worn(xml), respec: !!respec, set: Number(set) }));
    }
    if (req.method === 'POST' && req.url === '/api/why') {
      const { xml, add, set } = JSON.parse(await readBody(req));
      return send(res, 200, await ask({ cmd: 'why', xml: await worn(xml), add: [].concat(add).map(Number), set: Number(set) || undefined }));
    }
    if (req.method === 'POST' && req.url === '/api/verdict') {
      let { xml, item } = JSON.parse(await readBody(req));
      const raw = xml;
      const cls = (String(item).match(/^Item Class:\s*(.+)$/im) || [])[1] || '';
      const slots = ITEM_SLOTS.find(([re]) => re.test(cls));
      if (!slots) return send(res, 200, { ok: false, error: cls ? `Can't compare "${cls}" yet.` : 'Paste the item as copied in game (Ctrl+C over it), including the Item Class line.' });
      const by = blockedBy(xml), free = [...slots[1], ...(slots[1][0] === 'Ring 1' && thirdRing(xml) ? ['Ring 3'] : [])].filter((s) => !by[s]);
      if (slots[1][0] === 'Body Armour' && normalOnly(xml) && !/^Rarity:\s*Normal/im.test(item)) return send(res, 200, SMITH);
      if (!free.length) return send(res, 200, blockedError(by[slots[1][0]], slots[1][0]));
      xml = await worn(xml);
      const banner = await bannerOf(xml);
      if (slots[1][0] === 'Gloves' && stone.has(xml)) item = stone.convertItem(String(item));
      // anointments move to whatever amulet you buy, so both are compared without
      const amulet = slots[1][0] === 'Amulet';
      if (amulet) { xml = bare(xml); item = unanoint(String(item)); }
      // a jewel goes in any allocated socket of the passive tree: every one is tried
      if (slots[1][0] === 'Jewel') {
        const [info, [r]] = await inTurn(async (finder) => [await finder.loadBuild(xml), await finder.evalItems([{ slot: 'Jewel', text: item }])]);
        if (!r || !r.ok) return send(res, 200, { ok: false, error: (r && r.error) || 'Path of Building could not read this item.' });
        const ci = verdict.hasCI(info.stats), limit = Number((String(item).match(/^Limited to: (\d+)/m) || [])[1]) || 0;
        // a jewel at its limit goes only where another of its kind is
        const same = (m) => !!m.replacing && String(item).split(/\r?\n/).some((l) => l.trim() === m.replacing), full = limit && r.multi.filter(same).length >= limit;
        const multi = r.multi.filter((m) => !full || same(m));
        for (const m of multi) { // one that holds up passives takes them with it
          const off = takesOff(xml, m.slot)(item);
          if (!off.length) continue;
          const [x] = await inTurn(async (finder) => { await finder.loadBuild(emptied(xml, off).xml); return finder.evalItems([{ slot: m.slot, text: item }]); });
          if (x?.ok) { m.after = x.after; m.gone = off.map((s) => OFF[s.replace(/ (Swap|Set 3)$/, '')] || 'The passives this jewel holds up go too'); }
        }
        for (const m of multi) m.gone = [...(m.gone || []), ...keystones(xml, m.slot)(item)];
        return send(res, 200, { ok: true, results: multi.map((m) => ({ slot: m.slot, label: m.label, gone: m.gone, unread: notCounted(r.unread), ...judge(r.before, m.after, { ignoreChaos: ci, banner }) })).map(tradeoff).sort((a, b) => b.score - a.score) });
      }
      // a weapon is tried in every set that already uses its type, each with that set's skill and passives
      const found = slots[1][0].startsWith('Weapon') ? (await ask({ cmd: 'sets', xml, item })).sets : null;
      const sets = Array.isArray(found) && found.length ? found : [null];
      const all = [];
      let out = [];
      for (const s of sets) {
        // a two-hander also fits the other hand when one is already held there
        const names = [...new Set([...free, ...(s && s.off ? ['Weapon 2'] : [])])].map((slot) => slot + (s ? s.suffix : ''));
        const build = s ? inSet(xml, s) : xml, info = await inTurn((finder) => finder.loadBuild(build)), swaps = [], res = [];
        for (const slot of names) {
          const loss = await lossOf(s ? inSet(raw, s) : raw, slot, s && s.set);
          if (loss && amulet) loss.xml = bare(loss.xml);
          const [w, [r]] = await inTurn(async (finder) => { if (!loss) await finder.loadBuild(build); const w = await swapper(finder, build, slot, loss); return [w, await w.run([{ slot, text: item }])]; });
          swaps.push(w); res.push(r);
        }
        const ci = verdict.hasCI(info.stats);
        out = res;
        // every slot it fits, best first: the player decides which one to give up
        all.push(...res.map((r, i) => r && r.ok ? { slot: names[i], skill: s && s.skill, bare: amulet, gone: r.gone, unread: notCounted(r.unread), ...lessen(judge(r.before, r.after, { ignoreChaos: ci, banner }), swaps[i], item) } : null)
          .filter(Boolean).map(tradeoff).sort((a, b) => b.score - a.score));
      }
      return send(res, 200, all.length ? { ok: true, results: all } : { ok: false, error: (out.find((r) => r && r.error) || {}).error || 'Path of Building could not read this item.' });
    }
    if (req.method === 'POST' && req.url === '/api/find') {
      const { xml, slot, filters, stream } = JSON.parse(await readBody(req));
      const m = String(slot).match(/^(Weapon [12])( Swap| Set 3)$/);
      if (!SLOTS.includes(m ? m[1] : slot) && !/^Jewel \d+$/.test(slot)) return send(res, 200, { ok: false, error: 'No search for that slot.' });
      if (blockedBy(xml)[slot]) return send(res, 200, blockedError(blockedBy(xml)[slot], slot));
      if (slot === 'Body Armour' && normalOnly(xml)) return send(res, 200, { ok: false, error: 'Smith\'s Masterwork only allows a Normal body armour, so there are no modifiers to search for. Improve its sockets and augments instead.' });
      // a weapon is judged in its own set, with that set's skill and passives
      let build = await worn(xml), mine = xml, set;
      if (/^Weapon/.test(slot)) {
        const s = await kept({ cmd: 'pick', xml: build, set: m ? (m[2] === ' Swap' ? 2 : 3) : 1 });
        if (!s.ok) return send(res, 200, s);
        build = inSet(build, s); mine = inSet(xml, s); set = s.set;
      }
      const loss = await lossOf(mine, slot, set), live = current();
      const like = await kept({ cmd: 'like', xml: build }).catch(() => null);
      if (stream) { // matches go to the page as they are read, one JSON line each, then the whole answer as the last line
        res.writeHead(200, { 'Content-Type': 'application/x-ndjson' }).flushHeaders(); // the first match can be minutes away
        const line = (o) => res.write(JSON.stringify(o) + '\n');
        line({ done: await inTurn((finder) => find(finder, build, slot, { ...(filters || {}), like, loss, live, progress: (fresh) => line({ fresh }) }), true).catch((e) => ({ ok: false, error: String(e.message || e) })) });
        return res.end();
      }
      return send(res, 200, await inTurn((finder) => find(finder, build, slot, { ...(filters || {}), like, loss, live }), true));
    }
    // one slot's room for improvement; no trade searches
    if (req.method === 'POST' && req.url === '/api/rate') {
      const { xml, slot } = JSON.parse(await readBody(req));
      const m = String(slot).match(/^(Weapon [12])( Swap| Set 3)$/);
      if (!SLOTS.includes(m ? m[1] : slot)) return send(res, 200, { ok: false, error: 'No rating for that slot.' });
      if (blockedBy(xml)[slot]) return send(res, 200, blockedError(blockedBy(xml)[slot], slot));
      if (slot === 'Body Armour' && normalOnly(xml) && slotText(xml, slot)) return send(res, 200, /^\s*Rarity: NORMAL/im.test(slotText(xml, slot)) ? { ok: true, normal: true, score: 0, dps: 0, ehp: 0, res: 0, has: 1, mods: [], drop: [], only: [] } : SMITH);
      let build = await worn(xml), mine = xml, set;
      if (/^Weapon/.test(slot)) {
        const s = await kept({ cmd: 'pick', xml: build, set: m ? (m[2] === ' Swap' ? 2 : 3) : 1 });
        if (!s.ok) return send(res, 200, s);
        build = inSet(build, s); mine = inSet(xml, s); set = s.set;
      }
      return send(res, 200, await keep(build, 'rate ' + slot, async () => { const [loss, pen] = [await lossOf(mine, slot, set), await penOf(build)]; return inTurn((finder) => rate(finder, build, slot, loss, pen)); }).catch((e) => ({ ok: false, error: String(e.message || e) })));
    }
    // the augments worth swapping in the gear of the set in use, each item's change measured with the earlier ones in place
    if (req.method === 'POST' && req.url === '/api/runes') {
      const build = await worn(JSON.parse(await readBody(req)).xml);
      return send(res, 200, await keep(build, 'runes', async () => { const [pen, banner] = [await penOf(build), await bannerOf(build)]; return inTurn((finder) => runes.advice(finder, build, pen, banner)); }).catch((e) => ({ ok: false, error: String(e.message || e) })));
    }
    // every notable tried as the amulet's anointment, against the one it has now
    if (req.method === 'POST' && req.url === '/api/anoint') {
      const { xml, set } = JSON.parse(await readBody(req));
      const free = anointRoom(xml), names = anointNames(xml); // a free place is filled before one is replaced
      const r = await ask({ cmd: 'anoint', xml: free ? await worn(xml) : bare(await worn(xml)), set: Number(set) || undefined, held: free ? undefined : names[0] });
      if (!r.ok) return send(res, 200, r);
      return send(res, 200, { ...rank(r, free ? [] : names, names), free, noAmulet: !amuletId(xml) });
    }
    if (req.url === '/api/update') {
      const pkg = require('../package.json'), u = await require('./update.js').findUpdate(pkg.version, pkg.hotfix);
      return send(res, 200, { ok: u !== undefined, update: u ? { version: u.version, url: u.url } : null });
    }
    if (req.url === '/api/trade') return send(res, 200, status()); // what a running search is waiting for
    if (req.url === '/api/ping') return send(res, 200, { ok: true, version: require('../package.json').version, uncorrected: unpatched.length || undefined });
    // static files, kept inside web/
    const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'build-viewer.html';
    const file = path.resolve(WEB, rel);
    if (!file.startsWith(WEB + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(res, 404, 'Not found', 'text/plain');
    send(res, 200, fs.readFileSync(file), TYPES[path.extname(file)] || 'application/octet-stream');
  } catch (e) { send(res, 200, { ok: false, error: String(e.message || e) }); }
}).listen(PORT, '127.0.0.1', () => console.log(`Build viewer: http://127.0.0.1:${PORT}/build-viewer.html  (Ctrl+C to stop)`));
process.on('exit', () => { for (const e of [...calcs, ...finders]) try { e.stop(); } catch (_) {} });
process.on('SIGINT', () => process.exit(0));
