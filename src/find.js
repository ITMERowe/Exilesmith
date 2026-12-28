// The upgrade finder, after upgrade-checker (GPL-3.0, src/features/pob.js): PoB works out which stats matter for your build
// (resistances you're short of first), then every listing read from the trade site is judged in your build.
// shortcut: cheapest 20 matches only, because weighted search needs a signed-in session.
'use strict';
const { listingToItem } = require('../upgrade-checker/src/core/listing.js');
const { buildStatIndex } = require('../upgrade-checker/src/core/trade/stats.js');
const verdict = require('../upgrade-checker/src/core/pobverdict.js');
const stone = require('./stonefist.js');
const { obtainable, baseTags } = require('./obtainable.js');
const API = 'https://www.pathofexile.com/api/trade2', LEAGUE = 'Conquerors of Wraeclast';

let last = 0, statIndex = null, statsAsked = null;
// how long to hold off so the next request stays inside the windows the site says it allows ("max:seconds:penalty")
function waitFor(headers) {
  let ms = 0;
  for (const rule of (headers.get('x-rate-limit-rules') || '').split(',').filter(Boolean)) {
    const allowed = (headers.get(`x-rate-limit-${rule}`) || '').split(','), used = (headers.get(`x-rate-limit-${rule}-state`) || '').split(',');
    allowed.forEach((w, i) => {
      const [max, period] = w.split(':').map(Number), [now, , blocked] = String(used[i] || '').split(':').map(Number);
      if (blocked) ms = Math.max(ms, blocked * 1000);
      else if (max && now >= max - 1) ms = Math.max(ms, period * 1000);
    });
  }
  return ms;
}
const hold = {}; // search and fetch are limited separately
// The site also cuts off with no warning headers after some two dozen requests in half a minute, so stay well under
const BURST = 15, SPAN = 60000, sent = [];
const paced = (now) => (sent.length < BURST ? 0 : sent[sent.length - BURST] + SPAN - now);
// One budget for searches and fetches together: on 2026-12-22 the site refused the 31st search-or-fetch inside five minutes, with no header that warns of it.
// spent5 holds when each request went in the last five minutes: ours, and other programs' on this connection as far as the site's counters show them.
const BUDGET = 28, WINDOW = 300000, spent5 = [], others = {};
const room = (now) => { while (spent5.length && spent5[0] <= now - WINDOW) spent5.shift(); return spent5.length < BUDGET ? 0 : spent5[spent5.length - BUDGET] + WINDOW - now; };
const trail = {}; // when each kind was sent in the last five minutes, to set beside the site's own count
const tally = { search: 0, fetch: 0, data: 0, memo: 0 }; // requests sent by kind, and answers taken from memory
let calls = 0, waiting = null; // requests sent so far; the wait now in progress
let blocked = 0; // nothing is sent while the site has told us to stay away
// The holds survive a restart (a restart that forgot a block would send again and lengthen it). Only when the app gives a folder.
const STATE = process.env.PBV_STATE && require('path').join(process.env.PBV_STATE, 'trade-state.json'), fs = require('fs');
if (STATE) try {
  const s = JSON.parse(fs.readFileSync(STATE, 'utf8')), now = Date.now();
  blocked = Number(s.blocked) > now ? Number(s.blocked) : 0;
  sent.push(...(Array.isArray(s.sent) ? s.sent : []).filter((t) => t > now - SPAN).slice(-BURST));
  for (const k of ['search', 'fetch', 'data']) if (Number(s.hold?.[k]) > now) hold[k] = Number(s.hold[k]);
  last = Math.max(0, ...sent);
  spent5.push(...(Array.isArray(s.spent5) ? s.spent5 : []).filter((t) => t > now - WINDOW));
  for (const [into, from] of [[trail, s.trail], [others, s.others]]) for (const k of Object.keys(from || {})) into[k] = (from[k] || []).filter((t) => t > now - WINDOW);
} catch (_) { /* no saved state yet */ }
const save = () => { if (STATE) try { fs.mkdirSync(require('path').dirname(STATE), { recursive: true }); fs.writeFileSync(STATE, JSON.stringify({ blocked, sent, hold, spent5, trail, others })); } catch (_) { /* best effort */ } };
// one request at a time, spaced out; anything but success stops the search (no retries, no working around a block)
async function call(path, body) {
  const slow = (s) => new Error(`The trade site asks to slow down. Try again in ${s} seconds.`);
  if (blocked > Date.now()) throw slow(Math.ceil((blocked - Date.now()) / 1000));
  const kind = path.split('/')[1];
  const now = Date.now(), gap = last + 1500 - now, lim = (hold[kind] || 0) - now, pace = paced(now), budget = kind === 'data' ? 0 : room(now), ms = Math.max(0, gap, lim, pace, budget);
  waiting = ms > 1500 ? { until: now + ms, why: budget >= Math.max(lim, pace) ? 'budget' : lim >= pace ? 'limit' : 'pace' } : null;
  await new Promise((r) => setTimeout(r, ms));
  waiting = null;
  last = Date.now();
  if (sent.push(last) > BURST) sent.shift();
  if (kind !== 'data') spent5.push(last); // the stat list is left out: the refusal came after 30 searches and fetches plus one stat list
  calls++; tally[kind] = (tally[kind] || 0) + 1;
  (trail[kind] = (trail[kind] || []).filter((t) => t > last - SPAN * 5)).push(last);
  save(); // before sending too: a restart during the request must not forget it
  const r = await fetch(API + path, { method: body ? 'POST' : 'GET', headers: { 'User-Agent': 'poe-build-viewer', ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) });
  hold[kind] = Date.now() + waitFor(r.headers);
  // the site's five-minute count for this kind against ours: the rest is another program on this connection, and it spends the same budget
  const site5 = Number(((r.headers.get('x-rate-limit-ip-state') || '').split(',').find((w) => w.split(':')[1] === '300') || '').split(':')[0]);
  if (site5) {
    const seen5 = (others[kind] = (others[kind] || []).filter((t) => t > last - WINDOW));
    for (let n = site5 - trail[kind].filter((t) => t > last - WINDOW).length - seen5.length; n > 0; n--) { seen5.push(last); spent5.push(last); }
  }
  const j = await r.json().catch(() => null);
  // the site's counter against ours: if the site's is higher, something else on this connection is spending the same budget
  const mine = (sec) => trail[kind].filter((t) => t > last - sec * 1000).length;
  note(`${new Date(last).toISOString()} | ${kind} | ${r.status} | site counts ${r.headers.get('x-rate-limit-ip-state')} of limits ${r.headers.get('x-rate-limit-ip')} | this app sent ${mine(10)}/10s ${mine(60)}/60s ${mine(300)}/300s${r.status === 429 || r.status === 403 ? ` | refused: retry-after ${r.headers.get('retry-after')}, ${JSON.stringify(j && j.error)}` : ''}`);
  if (r.status === 429) { const s = Number(r.headers.get('retry-after')) || 60; blocked = Date.now() + s * 1000; save(); throw slow(s); }
  save();
  if (j && j.error && /complex/i.test(j.error.message)) return { tooComplex: true };
  if (!r.ok || !j) throw new Error(`The trade site refused the request (${r.status}${j && j.error ? ': ' + j.error.message : ''}).`);
  return j;
}
// what the page shows while it waits: seconds left of a block or a pause, and which rule
const status = () => { const now = Date.now(); return { blocked: Math.max(0, Math.ceil((blocked - now) / 1000)), wait: waiting ? Math.max(0, Math.ceil((waiting.until - now) / 1000)) : 0, why: waiting && waiting.why }; };
// Searches (by their body) and listings (by id) are remembered for ten minutes, so asking again costs no request
const TTL = 600000, memo = new Map();
const recall = (k) => { const m = memo.get(k); if (m && m.at > Date.now() - TTL) { tally.memo++; return m.v; } memo.delete(k); };
const keep10 = (k, v) => { if (memo.size > 5000) for (const old of [...memo.keys()].slice(0, 500)) memo.delete(old); memo.set(k, { at: Date.now(), v }); return v; };
const search = async (body) => {
  const k = 's' + JSON.stringify(body);
  return recall(k) || keep10(k, await call(`/search/poe2/${encodeURIComponent(LEAGUE)}`, body)); // a "too complex" answer is kept too
};
// Listings into `out` as they arrive: the remembered ones at once, the rest in tens (so a part-read search keeps what it read)
// shortcut: one finder at a time (serve.js runs them in turn), so one module-level hook; the page's single-item search sets it to show matches as they are read
let afterBatch = null;
const listings = async (s, ids, out) => {
  const need = [];
  for (const id of ids) { const m = recall('l' + id); if (m) out.push(m); else need.push(id); }
  if (afterBatch && out.length) await afterBatch();
  for (let i = 0; i < need.length; i += 10) {
    for (const x of (await call(`/fetch/${need.slice(i, i + 10).join(',')}?query=${s.id}&realm=poe2`)).result || []) { out.push(x); if (x && x.id) keep10('l' + x.id, x); }
    if (afterBatch) await afterBatch();
  }
};

// the form's minimums -> the trade site's own filters
function addFilters(filters, f) {
  const out = JSON.parse(JSON.stringify(filters || {}));
  const put = (group, key, val) => { const g = (out[group] = out[group] || { filters: {} }); g.disabled = false; g.filters[key] = val; };
  const n = (v) => (Number(v) > 0 ? Number(v) : null);
  if (n(f.price)) put('trade_filters', 'price', { max: n(f.price), option: ['exalted', 'divine', 'chaos'].includes(f.currency) ? f.currency : 'exalted' });
  for (const k of ['dps', 'pdps', 'edps', 'aps', 'crit', 'ev', 'es', 'ar']) if (n(f[k])) put('equipment_filters', k, { min: n(f[k]) });
  for (const k of ['lvl', 'str', 'dex', 'int']) if (n(f[k])) put('req_filters', k, { max: n(f[k]) });
  const stats = [['pseudo.pseudo_total_life', f.life], ['pseudo.pseudo_total_elemental_resistance', f.eleRes], ['pseudo.pseudo_total_chaos_resistance', f.chaosRes], ['explicit.stat_2250533757', f.move]]
    .filter((x) => n(x[1])).map(([id, v]) => ({ id, value: { min: n(v) }, ...(id === 'pseudo.pseudo_total_life' && !f.lifeOn && { disabled: true }) })); // life rides along unticked until asked for
  return { filters: out, stats: stats.length ? [{ type: 'and', filters: stats }] : [] };
}

// Only ask for stats that normally roll on that item. PoB also weighs one-off special mods (attack damage
// while on low life, energy shield from body armour), which almost no listing has. Normal affixes have 3+ tiers.
const TIERS = new Function(require('fs').readFileSync(require('path').join(__dirname, '../web/tiers.js'), 'utf8') + ';return TIERS_MAP')();
const norm = (t) => t.replace(/[+-]?\d+(\.\d+)?/g, '#').toLowerCase().replace(/[^a-z#%]+/g, ' ').trim();
function rolls(slot, text) {
  const cls = slot.replace(/ \d$/, '');
  if (!/^(Ring|Amulet|Belt)$/.test(cls)) return true; // tiers.js has no armour classes
  return new Set((TIERS[`${cls}|${norm(text)}`] || []).map((x) => x[0])).size >= 3;
}

// the saved text of the item now in a slot
function slotText(xml, slot) {
  // a jewel sits in a socket of the passive tree in use, not in the item set
  const socket = (slot.match(/^Jewel (\d+)$/) || [])[1];
  if (socket) {
    const specs = xml.match(/<Spec\b[\s\S]*?<\/Spec>/g) || [], n = Number((xml.match(/<Tree\b[^<>]*?\bactiveSpec="(\d+)"/) || [])[1]);
    const id = ((specs[n - 1] || specs[0] || '').match(new RegExp(`<Socket\\b(?=[^<>]*\\bnodeId="${socket}")[^<>]*\\bitemId="([1-9]\\d*)"`)) || [])[1];
    const at = id ? xml.search(new RegExp(`<Item id="${id}"[^<>]*>`)) : -1;
    return at < 0 ? '' : xml.slice(at, xml.indexOf('</Item>', at));
  }
  const block = xml.slice(...activeBlock(xml, 'ItemSet', 'Items', 'activeItemSet'));
  const tag = (block.match(/<Slot\b[^<>]*>/g) || []).find((t) => t.includes(`name="${slot}"`));
  const id = tag && (tag.match(/\bitemId="([1-9]\d*)"/) || [])[1];
  const at = id ? xml.search(new RegExp(`<Item id="${id}"[^<>]*>`)) : -1;
  return at < 0 ? '' : xml.slice(at, xml.indexOf('</Item>', at));
}

// adds up one kind of "+N to ..." line; a saved roll is either "+33%" or a range "+(36-40)%" with its place in {range:0.75}
const sumRolls = (text, what) => text.split('\n').reduce((sum, line) => {
  const m = line.match(/\+\(?(\d+)(?:-(\d+)\))?%? to (.+)/);
  if (!m || !what.test(m[3])) return sum;
  const at = Number((line.match(/\{range:([\d.]+)\}/) || [])[1] ?? 0.5);
  return sum + Math.round(Number(m[1]) + (Number(m[2] ?? m[1]) - Number(m[1])) * at);
}, 0);

// the resistance the item now in a slot gives, which leaves with it
const givenRes = (xml, slot, el) => sumRolls(slotText(xml, slot), new RegExp(`(${el}|all Elemental).*Resistances?`, 'i'));

// What a replacement must bring to be worth a look when the current item is good: its skill levels, the
// attributes the build would be short of without it, and for a weapon about the same damage.
function keeps(xml, slot, st, dps) {
  // rune and enchant lines move with your runes, so a replacement need not carry them
  const text = slotText(xml, slot).split('\n').filter((l) => !/\{(rune|enchant)\}/.test(l)).join('\n'), stats = [];
  for (const kind of new Set([...text.matchAll(/to (Level of all [A-Za-z ]*Skills)/g)].map((m) => m[1]))) stats.push([`# to ${kind}`, sumRolls(text, new RegExp(`^${kind}`))]);
  for (const [short, long] of [['Str', 'Strength'], ['Dex', 'Dexterity'], ['Int', 'Intelligence']]) {
    const need = Math.ceil((st[`Req${short}`] || 0) - ((st[short] || 0) - sumRolls(text, new RegExp(`^(${long}|all Attributes)`))));
    if (need > 0) stats.push([`# to ${long}`, need]);
  }
  const own = /^Weapon/.test(slot) && Number(dps) > 0 ? Number(dps) : 0;
  // other stats make up the rest of a weapon's worth, so ask for clearly more damage first and relax
  return stats.length || own ? { stats, floors: own ? [1.4, 1.15, 0.95].map((x) => Math.floor(own * x)) : [0] } : null;
}

// PoB's stat picks for a slot, kept so searching again is quicker
let cache = {};
async function prepare(engine, xml, slot) {
  // always load: the engine may hold another character by now, and listings are judged in whatever it holds
  const info = await engine.loadBuild(xml);
  if (cache.xml === xml && cache.slot === slot) return cache;
  const st = info.stats || {};
  // the damage number your build is judged on, the same one pobverdict compares
  const dmg = st.FullDPS > 0 ? 'FullDPS' : st.MinionCombinedDPS > 0 ? 'MinionCombinedDPS' : 'CombinedDPS';
  // a Time-Lost jewel works on a radius, and Path of Building weighs those separately
  const jewelType = /^Jewel /.test(slot) && /Time-Lost/.test(slotText(xml, slot)) ? 'Radius' : undefined;
  const pq = await engine.makeQuery({ slot, ...(jewelType && { jewelType }), weights: [{ stat: dmg, weightMult: 0.6 }, { stat: 'TotalEHP', weightMult: 0.4 }] });
  const parsed = typeof pq.query === 'string' ? JSON.parse(pq.query) : pq.query;
  const all = parsed.query || parsed;
  const short = ['Fire', 'Cold', 'Lightning'].filter((e) => Math.max(st[`${e}Resist`], st[`${e}ResistTotal`] ?? -Infinity) - givenRes(xml, slot, e) < (st[`${e}ResistMax`] || 75) - 0.5);

  // upgrade-checker's signed-out rule (trade/queries.js countOnly): N of your key stats at half a good roll or better.
  // PoB gives each stat's typical gain ("mean") and gain per point ("weight"), so mean/weight is a typical roll.
  // two ratings may start at once: the list is still asked for once
  statsAsked = statsAsked || call('/data/stats').then(buildStatIndex).catch((e) => { statsAsked = null; throw e; });
  statIndex = await statsAsked;
  const names = new Map(statIndex.all.map((e) => [e.id, e.text]));
  const isShort = (m) => +short.some((e) => names.get(m.id) === `#% to ${e} Resistance`);
  // every stat worth having on this slot, best first
  const mods = (pq.modWeights || []).filter((m) => m.id.startsWith('explicit.') && m.weight > 0 && names.has(m.id) && rolls(slot, names.get(m.id)) && !/ and .*(Resistances|Strength|Dexterity|Intelligence)/.test(names.get(m.id))).sort((a, b) => b.mean - a.mean || (a.id < b.id ? -1 : 1)) // equal stats come in a random order
    .sort((a, b) => isShort(b) - isShort(a))
    .map((m) => ({ id: m.id, text: names.get(m.id), roll: m.mean / m.weight }));
  const key = slot === 'Gloves' && stone.has(xml) ? await stoneKey(engine, xml)
    : mods.slice(0, 10).map(({ id, text, roll }) => ({ id, text, min: Math.max(1, Math.floor(0.5 * roll)) }));
  return (cache = { xml, slot, st, all, key, mods });
}

// The rating asks how much better this item could be: its modifiers swapped, one at a time, for the stats your
// build values most. A unique has nothing to keep, so a rare is filled from its bare base instead.
// shortcut: greedy, one typical roll per stat, no price; a modifier in neither list takes no prefix or suffix room.
const AFFIX = new Function(require('fs').readFileSync(require('path').join(__dirname, '../web/mods.js'), 'utf8') + ';return MODS_MAP')();
const ENTITY = { apos: "'", quot: '"', lt: '<', gt: '>', amp: '&' };
const plainLine = (line) => line.replace(/\{[^}]*\}/g, '').replace(/\([\d.]+-[\d.]+\)/g, '#');
const sideOf = (line) => AFFIX[norm(plainLine(line))];
// a saved line as the game shows it: each range at its roll
const shown = (line) => {
  const at = Number((line.match(/\{range:([\d.]+)/) || [])[1] ?? 0.5);
  return line.replace(/\{[^}]*\}/g, '').replace(/\((\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)\)/g, (_, a, b) => Math.round(Number(a) + (b - a) * at));
};

// the saved item as its header (implicits and augments included) and its own modifiers
function parts(saved) {
  const text = saved.replace(/&(apos|quot|lt|gt|amp);/g, (_, e) => ENTITY[e]);
  const lines = text.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('<'));
  // a roll may be kept beside the text: <ModRange id="n"> is the nth line that has a range
  const ranged = lines.flatMap((l, n) => (/\(-?[\d.]+--?[\d.]+\)/.test(l) ? [n] : []));
  for (const [, id, range] of text.matchAll(/<ModRange id="(\d+)" range="([\d.]+)"/g)) {
    const n = ranged[id - 1];
    if (n !== undefined && !lines[n].includes('{range:')) lines[n] = `{range:${range}}` + lines[n];
  }
  const at = lines.findIndex((l) => /^Implicits: \d+/.test(l));
  if (at < 0) return null;
  const end = at + 1 + Number(lines[at].split(' ')[1]);
  return { unique: lines.includes('Rarity: UNIQUE'), head: lines.slice(0, end).map((l) => l.replace(/^Rarity: UNIQUE$/, 'Rarity: RARE')),
    own: lines.slice(end).filter((l) => !/^(Twice )?(Corrupted|Mirrored|Sanctified)$/.test(l)) };
}

// a pool stat as an item line
function modLine(m) {
  const plain = m.text.replace(/ \(Local\)$/i, ''), n = Math.max(1, Math.round(m.roll));
  const span = [Math.max(1, Math.round(n * 0.7)), Math.round(n * 1.3)];
  let i = 0;
  const text = /# to #/.test(plain) ? plain.replace(/#/g, () => span[i++]) : plain.replace(/#/g, n);
  return /^#%? to /.test(plain) ? `+${text}` : text;
}

// every set of modifiers one change away: a pool line in place of one of them, or added where there is room
function variants(set, pool) {
  const out = [];
  for (const line of pool) {
    const same = set.findIndex((l) => norm(plainLine(l)) === norm(line));
    for (const i of same < 0 ? [...set.keys(), set.length] : [same]) {
      const next = [...set];
      next[i] = line; // the cap is at least what is there: an implicit listed among them can make seven
      if (next[i] !== set[i] && next.length <= Math.max(6, set.length) && ['P', 'S'].every((s) => next.filter((l) => sideOf(l) === s).length <= 3)) out.push(next);
    }
  }
  return out;
}

async function rate(engine, xml, slot) {
  if (slot === 'Gloves' && stone.has(xml)) return { ok: false, error: 'Way of the Stonefist rewrites gloves, so they are not rated.' };
  if (slot === 'Amulet') xml = bare(xml);
  const saved = slotText(xml, slot);
  if (!saved) return { ok: false, error: 'Nothing is worn there.' };
  const { st, mods } = await prepare(engine, xml, slot);
  const item = parts(saved);
  // only ordinary affixes, not one-off special mods
  // measured against what your level can realistically get, not against the best the game has
  const level = Number((xml.match(/<Build\b[^<>]*?\blevel="(\d+)"/) || [])[1]) || 100;
  const tags = item && baseTags(item.head);
  const pool = mods.filter((m) => AFFIX[norm(m.text.replace(/ \(Local\)$/i, ''))])
    .map((m) => { const roll = obtainable(slot, m.text, level, tags); return roll === undefined ? m : roll && { ...m, roll }; })
    .filter(Boolean).slice(0, 16).map(modLine);
  if (!item || !pool.length) return { ok: false, error: 'Path of Building found no stat that helps here.' };
  const read = (sets) => engine.evalItems(sets.map((set) => ({ slot, text: [...item.head, ...set].join('\n') })));
  const [now] = await engine.evalItems([{ slot, text: [...item.head.map((l) => (item.unique ? l.replace('Rarity: RARE', 'Rarity: UNIQUE') : l)), ...item.own].join('\n') }]);
  if (!now?.ok) return { ok: false, error: now?.error || 'Path of Building could not read this item.' };
  const opts = { ignoreChaos: verdict.hasCI(st) };
  let set = item.unique ? [] : item.own, best = item.unique ? { score: -Infinity } : { score: 0 };
  for (let round = 0; round < 6; round++) {
    const tries = variants(set, pool);
    if (!tries.length) break;
    let pick = null;
    (await read(tries)).forEach((r, i) => {
      if (!r?.ok) return;
      const v = judge(now.after, r.after, opts);
      // a swap on your own item must not break anything; a bare base starts out short of everything
      if ((item.unique || !v.breaks.length) && v.score > (pick || best).score + (pick ? 0 : 0.5)) pick = { ...v, set: tries[i] };
    });
    if (!pick) break;
    best = pick; set = pick.set;
  }
  const gain = best.score > 0;
  // how much of that better item's worth yours already has, both counted from the bare base. Weapon stats move damage so
  // much that a strong weapon would otherwise look poor beside a weak belt.
  let has;
  if (!item.unique && gain) {
    const [blank, top] = await read([[], set]);
    const worth = (r) => (blank?.ok && r?.ok ? judge(blank.after, r.after, opts).score : 0), all = worth(top);
    if (all > 0) has = Math.max(0, Math.min(1, worth(now) / all));
  }
  // what a rare can't bring: skills the unique grants, and effects. A plain number line (life, spirit, damage) is
  // only a stat, which the comparison already weighs, so a unique worn for its stats is rated like anything else.
  const grants = item.unique ? [...item.head, ...item.own].map((l) => (l.match(/Grants Skill: Level \d+ (.+)/) || [])[1]).filter(Boolean) : [];
  const only = item.unique ? item.own.map(shown).filter((l) => !/^([+-]?\d|Adds |Leeches |Gain |Grants Skill)/.test(l)) : [];
  return { grants, only, has, ok: true, score: gain ? best.score : 0, dps: gain ? best.dps.pct : 0, ehp: gain ? best.ehp.pct : 0, res: gain ? best.resGain : 0, unique: item.unique,
    mods: gain ? set.filter((l) => !item.own.includes(l)) : [], drop: gain && !item.unique ? item.own.filter((l) => !set.includes(l)).map(shown) : [] };
}

// With Way of the Stonefist a listing's modifiers are not what you get, so Path of Building's picks would ask for the
// wrong ones. Each modifier the site can search for is tried as what it turns into, and the best ones are asked for.
async function stoneKey(engine, xml) {
  const worn = slotText(xml, 'Gloves').replace(/^<Item[^\n]*\n/, '').trim() || stone.convertItem('Rarity: RARE\nNew Item\nDesert Cap\nImplicits: 0');
  const families = new Map();
  for (const m of stone.DATA.mods) if (m[0].length === 1) (families.get(stone.shape(m[0][0])) || families.set(stone.shape(m[0][0]), []).get(stone.shape(m[0][0]))).push(m);
  const tried = [];
  for (const [shape, rows] of families) {
    const id = statIndex.all.find((e) => e.id.startsWith('explicit.') && norm(e.text) === norm(shape))?.id;
    if (!id) continue;
    const [from, to] = rows[Math.floor(rows.length / 2)]; // a middling tier: what listings usually have
    const lows = (stone.at(from[0], 0).match(/\d+(\.\d+)?/g) || [1]).map(Number);
    tried.push({ id, text: from[0], min: Math.max(1, Math.floor(lows.reduce((a, b) => a + b) / lows.length)), add: to.map((l) => stone.at(l, 0.5)) });
  }
  const out = await engine.evalItems(tried.map((t) => ({ slot: 'Gloves', text: [worn, ...t.add].join('\n') })));
  const now = await engine.evalItems([{ slot: 'Gloves', text: worn }]);
  const gain = (o) => (o && o.ok ? judge(o.before, o.after, {}).score : -Infinity);
  const base = gain(now[0]);
  return tried.map((t, i) => ({ ...t, gain: gain(out[i]) - base })).filter((t) => t.gain > 0).sort((a, b) => b.gain - a.gain).slice(0, 10).map(({ id, text, min }) => ({ id, text, min }));
}

// Anointments are re-applied to whatever amulet you buy, so amulets are compared bare: yours loses its own too.
// where the chosen <tag> of a build with several starts and ends (plain scans: a hostile code can't stall them)
function activeBlock(xml, tag, holder, attr) {
  const want = (xml.match(new RegExp(`<${holder}\\b[^<>]*?\\b${attr}="(\\d+)"`)) || [])[1];
  const opens = [...xml.matchAll(new RegExp(`<${tag}\\b[^<>]*>`, 'g'))];
  const m = opens.find((o) => new RegExp(`\\bid="${want}"`).test(o[0])) || opens[0];
  if (!m) return [0, xml.length];
  const end = xml.indexOf(`</${tag}>`, m.index);
  return [m.index, end < 0 ? xml.length : end];
}
// Path of Building only counts allies near you when its settings say so. The Knight's Squire stays at your side, so it counts as one; a number set in the build wins.
function squireNear(xml) {
  const skills = xml.slice(...activeBlock(xml, 'SkillSet', 'Skills', 'activeSkillSet'));
  const out = skills.split(/(?=<Skill\b)/).some((s) => /^<Skill\b[^<>]*\benabled="true"/.test(s) && (s.match(/<Gem\b[^<>]*>/g) || []).some((g) => /\bskillId="SquireCompanionPlayer"/.test(g) && !/\benabled="false"/.test(g)));
  return out ? setting(xml, 'multiplierNearbyAlly', 1) : xml;
}
// Path of Building reads no Rage unless the settings say how much. It is full in a fight only if something keeps feeding it:
// Eternal Rage, a Rage support on the main skill, or "Gain Rage on Melee Hit" on worn gear with a melee main skill, and Rageforged is not spending it.
// shortcut: passives that give Rage on hit are not looked at, and spear skills count as thrown; read both from PoB if builds turn up without the setting
const GEMS = new Function(require('fs').readFileSync(require('path').join(__dirname, '../web/gems.js'), 'utf8') + ';return GEMS')();
function fullRage(xml) {
  const skills = xml.slice(...activeBlock(xml, 'SkillSet', 'Skills', 'activeSkillSet')).split(/(?=<Skill\b)/).filter((s) => /^<Skill\b/.test(s))
    .map((s) => /^<Skill\b[^<>]*\benabled="false"/.test(s) ? [] : (s.match(/<Gem\b[^<>]*>/g) || []).filter((g) => !/\benabled="false"/.test(g)).map((g) => (g.match(/\bskillId="([^"]*)"/) || [])[1] || ''));
  const main = skills[((xml.match(/<Build\b[^<>]*\bmainSocketGroup="(\d+)"/) || [])[1] || 1) - 1] || [], has = (l, re) => l.some((id) => re.test(id));
  const worn = () => {
    const ids = new Set([['ItemSet', 'Items', 'activeItemSet'], ['Spec', 'Tree', 'activeSpec']].flatMap((a) => [...xml.slice(...activeBlock(xml, ...a)).matchAll(/\bitemId="([1-9]\d*)"/g)].map((m) => m[1])));
    return xml.split(/(?=<Item\b)/).some((s) => ids.has((s.match(/^<Item\b[^<>]*\bid="(\d+)"/) || [])[1]) && /^\s*(\{[^}\n]*\})*Gain \d+ Rage on Melee Hit/m.test(s));
  };
  const fed = skills.some((l) => has(l, /^EternalRagePlayer$/)) || !has(main, /^SupportRageforged/) &&
    (has(main, /^SupportRagePlayer/) || main.some((id) => /Sword|Mace|Axe|Dagger|Quarterstaff|Flail|Any weapon/.test((GEMS[id] || [])[3])) && worn());
  return fed ? setting(xml, 'multiplierRage', 30) : xml;
}
// a number in the settings in use, unless the build has its own
function setting(xml, name, number) {
  const tag = /<ConfigSet\b/.test(xml) ? 'ConfigSet' : 'Config', [at, end] = activeBlock(xml, tag, 'Config', 'activeConfigSet');
  const open = xml.slice(at).match(new RegExp(`^<${tag}\\b[^<>]*>`)), input = `<Input name="${name}" number="${number}"/>`;
  if (!open) return xml.replace('</PathOfBuilding2>', `<Config>${input}</Config></PathOfBuilding2>`);
  if (/\/>$/.test(open[0])) return xml.slice(0, at) + open[0].replace(/\s*\/>$/, '>') + input + `</${tag}>` + xml.slice(at + open[0].length);
  if (new RegExp(`<Input\\b[^<>]*\\bname="${name}"`).test(xml.slice(at, end))) return xml;
  return xml.slice(0, at + open[0].length) + input + xml.slice(at + open[0].length);
}
// the item id in the amulet slot of the item set in use
function amuletId(xml) {
  const block = xml.slice(...activeBlock(xml, 'ItemSet', 'Items', 'activeItemSet'));
  const slot = (block.match(/<Slot\b[^<>]*>/g) || []).find((t) => /\bname="Amulet"/.test(t));
  return (slot && (slot.match(/\bitemId="([1-9]\d*)"/) || [])[1]) || null;
}
const unanoint = (text) => text.replace(/^(\{enchant\})?Allocates [^\n]*(\n|$)/gm, '');
function bare(xml) {
  const id = amuletId(xml);
  if (!id) return xml;
  return xml.replace(new RegExp(`<Item id="${id}"[^>]*>[\\s\\S]*?</Item>`), (item) => {
    const cut = item.replace(/\r?\n[^\n]*\{enchant\}Allocates [^\r\n<]*/g, '');
    const gone = (item.match(/\{enchant\}Allocates /g) || []).length;
    return cut.replace(/Implicits: (\d+)/, (_, n) => `Implicits: ${n - gone}`);
  });
}

// Augments that say "Limited to: 1" can be worn once, so a listing carrying one that is already on another piece is no buy.
// src/limited.json (tools/build-limited.js): each such augment, the line it gives per kind of gear, and the trade stat that line searches as.
const LIM = require('./limited.json').augments;
const ARMOUR = { Helmet: 'Helmets', 'Body Armour': 'Body Armours', Gloves: 'Gloves', Boots: 'Boots' }, ARMOUR_LABELS = new Set(['Helmets', 'Body Armours', 'Gloves', 'Boots', 'Armour']);
// the kinds of gear an augment lists that the searched slot can be: armour by its own name, a weapon slot by anything that is not armour
// (a weapon slot may hold a shield, focus or sceptre; extra labels only add stats no listing there can carry)
function labelsFor(slot) {
  const cls = slot.replace(/ (Swap|Set 3)$/, '').replace(/ \d$/, '');
  if (ARMOUR[cls]) return [ARMOUR[cls], 'Armour', 'All Equipment'];
  if (/^Weapon/.test(cls)) return [...new Set(Object.values(LIM).flatMap((a) => Object.keys(a.by)))].filter((l) => !ARMOUR_LABELS.has(l));
  return ['All Equipment'];
}
// names of the limited augments on every other piece in the item set in use, both weapon sets included
function wornLimited(xml, slot) {
  const block = xml.slice(...activeBlock(xml, 'ItemSet', 'Items', 'activeItemSet')), found = new Set();
  for (const tag of block.match(/<Slot\b[^<>]*>/g) || []) {
    const name = (tag.match(/\bname="([^"]*)"/) || [])[1], id = (tag.match(/\bitemId="([1-9]\d*)"/) || [])[1];
    if (!name || name === slot || !id) continue; // the piece being searched for takes its augment with it
    const at = xml.search(new RegExp(`<Item id="${id}"[^<>]*>`));
    if (at < 0) continue;
    for (const m of xml.slice(at, xml.indexOf('</Item>', at)).matchAll(/^\s*Rune: (.+?)\s*$/gm)) { const n = m[1].replace(/&apos;/g, "'").replace(/&amp;/g, '&'); if (LIM[n]) found.add(n); }
  }
  return [...found];
}
const NOT_MAX = 20; // shortcut: a guess at how many filters the site takes; the rest are checked after reading. Raise it once a live search says more are fine
// not: the "not" group for the search; marks: [{name, key, num}] to look for in what is read. marks lists the lines the search leaves out
function limitedCheck(xml, slot) {
  const labels = labelsFor(slot), worn = wornLimited(xml, slot), lines = [];
  for (const n of worn) {
    const members = LIM[n].g === n ? [n] : [n, ...Object.keys(LIM).filter((m) => m !== n && LIM[m].g === LIM[n].g)]; // a group is one limit for all its members
    for (const m of members) for (const l of labels) for (const [key, id, kind, num] of LIM[m].by[l] || []) if (id && id.startsWith('rune.')) lines.push({ name: m, key, id, kind, num });
  }
  const seen = new Set(), uniq = lines.filter((l) => !seen.has(l.id + '|' + l.num) && seen.add(l.id + '|' + l.num));
  const hide = uniq.filter((l) => l.kind !== 'none').slice(0, NOT_MAX);
  const filters = hide.map((l) => (l.kind === 'val' ? { id: l.id, value: { min: l.num, max: l.num } } : { id: l.id }));
  return { not: filters.length ? [{ type: 'not', filters }] : [], marks: uniq.filter((l) => !hide.includes(l)), all: uniq };
}
// what the listing's augment lines say about a limited augment worn elsewhere, or ''
function markLimited(text, marks) {
  const got = String(text || '').split('\n').filter((l) => /\(rune\)\s*$/.test(l)).map((l) => l.replace(/\s*\(rune\)\s*$/, ''))
    .map((l) => ({ key: l.replace(/\d+(\.\d+)?/g, '#').replace(/^\+/, '').toLowerCase().replace(/[^a-z0-9#%]+/g, ' ').trim(), num: Number((l.match(/[+-]?\d+(\.\d+)?/) || [])[0]) }));
  const names = [...new Set(marks.filter((w) => got.some((g) => g.key === w.key && (w.num == null || g.num === w.num))).map((w) => w.name))];
  return names.length ? `May carry ${names.join(', ')}: only one can be worn, and you wear one already.` : '';
}

// Path of Building's verdict, plus life leech: it moves neither damage nor effective HP (needs setup.ps1's patch)
function judge(before, after, opts) {
  const v = verdict.judge(before, after, opts);
  const a = before?.LifeLeechGainRate || 0, b = after?.LifeLeechGainRate || 0;
  if (!v || Math.abs(b - a) < 1) return v;
  v.leech = { from: a, to: b };
  if (b < a * 0.75) {
    v.breaks.push(`Life leech drops ${Math.round((1 - b / a) * 100)}%`);
    if (/^(upgrade|small|same)$/.test(v.verdict)) v.verdict = v.score > 0 ? 'risky' : 'downgrade';
  }
  return v;
}
// "Upgrade" means nothing that matters goes down; a gain bought with a loss is a trade-off
// a dip under 1% is noise from a swapped attribute, not a reason to hide an upgrade
const tradeoff = (x) => (/^(upgrade|small)$/.test(x.verdict) && (x.dps.pct <= -1 || x.ehp.pct <= -1) ? { ...x, verdict: 'tradeoff' } : x);

// The most listings one search reads: the site hands them out 10 a request, so more takes many minutes
const MOST = 150;
// Every listing a search matches. The site returns 100 ids at most, so a bigger weapon search is cut into
// damage bands (strongest first); anything else is read from both price ends.
async function everyMatch(query, seen, raw) {
  const ask = (filters, order = 'asc') => search({ query: { ...query, filters }, sort: { price: order } });
  const read = async (s) => {
    const ids = s.result.filter((id) => !seen.has(id)).slice(0, Math.max(0, MOST - raw.length));
    for (const id of ids) seen.add(id);
    await listings(s, ids, raw);
  };
  const first = await ask(query.filters);
  if (first.tooComplex) return 0;
  const floor = query.filters.equipment_filters?.filters?.dps?.min;
  if (first.total <= 100) await read(first);
  else if (!floor) { await read(first); await read(await ask(query.filters, 'desc')); }
  else {
    const band = async (lo, hi) => {
      if (raw.length >= MOST) return;
      const filters = JSON.parse(JSON.stringify(query.filters));
      filters.equipment_filters.filters.dps = hi ? { min: lo, max: hi } : { min: lo };
      const s = await ask(filters);
      const mid = hi ? Math.floor((lo + hi) / 2) : Math.floor(lo * 1.25);
      if (s.total > 100 && mid > lo && (!hi || mid < hi)) { await band(mid, hi); await band(lo, mid); } else await read(s);
    };
    await band(floor);
  }
  return first.total;
}

// n of the list, evenly from first to last
const spread = (a, n) => (a.length <= n ? a : Array.from({ length: n }, (_, i) => a[Math.round((i * (a.length - 1)) / (n - 1))]));
async function findInner(engine, xml, slot, want = {}) {
  const calls0 = calls;
  // how far under the form's minimums a roll may be, in percent (the form's slider)
  const slack = Number.isFinite(Number(want.slack ?? 20)) ? Math.min(50, Math.max(0, Number(want.slack ?? 20))) : 20;
  if (slot === 'Amulet') xml = bare(xml);
  const { st, all, key } = await prepare(engine, xml, slot);
  // nothing ticked: Path of Building's own stats. Ticked stats are required, all of them.
  const picked = (Array.isArray(want.stats) ? want.stats : []).filter((k) => /^(explicit|implicit|rune|pseudo)\.\w+$/.test(k.id))
    .map((k) => ({ id: k.id, value: { min: Math.max(1, Math.floor((Number(k.min) || 1) * (100 - slack) / 100)) } }));
  const extra = addFilters(all.filters, want);
  const main = [...new Map([...(extra.stats[0] ? extra.stats[0].filters : []), ...picked].map((f) => [f.id, f])).values()];
  const base = main.length ? [{ type: 'and', filters: main }] : [];
  const lim = limitedCheck(xml, slot);
  let notg = lim.not; // emptied if the site calls it too complex
  const auto = !picked.length;
  // "at least N of the best five": start strict, loosen while there is too little to choose from
  const ladder = auto ? [[5, 4], [5, 3], [5, 2], [5, 1], [3, 1]] : [[0, 0]];
  let r, stats;
  // looser rungs only match more, so bisect for the strictest rung with 20 or more instead of trying them in turn
  const tried = new Map();
  const probe = async (i, canDrop) => {
    if (tried.has(i)) return tried.get(i);
    const [size, need] = ladder[i];
    const top = key.slice(0, size).map((k) => ({ id: k.id, value: { min: k.min } }));
    const build = () => [...base, ...(top.length ? [{ type: 'count', value: { min: Math.min(need, top.length) }, filters: top }] : []), ...notg];
    const ask = (stats) => search({ query: { status: { option: 'securable' }, filters: extra.filters, stats }, sort: { price: 'asc' } });
    let next = build(), got = await ask(next), dropped = false;
    if (got.tooComplex && notg.length) {
      // the same rung without the "not" group says whether it was the group; if so it stays off and listings are marked after reading
      const kept = notg; notg = []; next = build(); got = await ask(next);
      if (got.tooComplex) notg = kept; else dropped = true;
    }
    if (dropped && canDrop) return 'drop';
    const res = got.tooComplex ? null : { got, next };
    tried.set(i, res);
    return res;
  };
  let lo, hi, enough, again;
  do {
    again = false; tried.clear(); lo = 0; hi = ladder.length - 1; enough = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1, p = await probe(mid, true);
      if (p === 'drop') { again = true; break; } // start over without the group: every rung must be asked the same way
      if (p && p.got.total >= 20) { enough = mid; hi = mid - 1; } else lo = mid + 1;
    }
  } while (again);
  // none had enough: the loosest rung the site would take
  for (let i = enough >= 0 ? enough : ladder.length - 1; i >= 0 && !r; i--) {
    const p = await probe(i);
    if (p) { r = p.got; stats = p.next; }
  }
  if (!r) throw new Error('The trade site says these filters are too complex while signed out. Untick a stat or clear a minimum.');
  // the link opens the same search on the trade site
  const url = { query: { status: { option: 'securable' }, filters: extra.filters, stats }, sort: { price: 'asc' } };
  // The site lists cheapest first and hands out 100 at most. With a budget and more than that,
  // ask again above a third and two thirds of it, so dearer items are looked at too.
  const bands = [r];
  // quick (the sweep over every item) takes a sample; a single item's search reads every match
  const full = !want.quick;
  const fists = slot === 'Gloves' && stone.has(xml);
  // what your gloves give now is not what a listing shows once it is converted, so no "keeps" search for Stonefists
  const keep = auto && !fists && keeps(xml, slot, st, want.own);
  const price = extra.filters.trade_filters?.filters?.price;
  if (price && r.total > 100 && !(full && !keep)) for (const part of [1 / 3, 2 / 3]) {
    const filters = JSON.parse(JSON.stringify(extra.filters));
    filters.trade_filters.filters.price.min = Math.max(1, Math.round(price.max * part));
    const got = await search({ query: { status: { option: 'securable' }, filters, stats }, sort: { price: part > 0.5 ? 'desc' : 'asc' } }).catch(() => null); // the top band from the budget down
    if (got && got.result && got.result.length) bands.push(got);
  }
  const raw = [], seen = new Set();
  let matched = r.total, stopped = '';
  const sample = async () => {
    for (const s of bands) {
      const ids = spread(s.result.filter((id) => !seen.has(id)), Math.ceil(20 / bands.length));
      for (const id of ids) seen.add(id);
      await listings(s, ids, raw);
    }
  };
  // The cheapest matches rarely beat a good item, so also ask for ones that keep what it gives
  const must = keep ? keep.stats.map(([text, min]) => ({ id: statIndex.all.find((e) => e.text === text && e.id.startsWith('explicit.'))?.id, value: { min } })).filter((f) => f.id) : [];
  const all2 = [...main, ...must];
  const better = (floor) => {
    const filters = JSON.parse(JSON.stringify(extra.filters));
    if (floor) {
      const g = (filters.equipment_filters = filters.equipment_filters || { filters: {} });
      g.disabled = false;
      g.filters.dps = { min: Math.max(floor, g.filters.dps?.min || 0) };
    }
    return { status: { option: 'securable' }, filters, stats: [...(all2.length ? [{ type: 'and', filters: all2 }] : []), ...notg] };
  };
  // only the slot asked about: a ring for one finger says nothing about replacing the other
  const slots = [slot], ci = verdict.hasCI(st), done = [];
  let judgedTo = 0, fetched = 0;
  const judgeNew = async () => {
    const from = judgedTo; judgedTo = raw.length;
    const items = raw.slice(from).filter(Boolean).map((x) => ({ item: listingToItem(x, slot.replace(/ (Swap|Set 3)$/, '').replace(/ \d+$/, '')), price: x.listing && x.listing.price, icon: x.item && x.item.icon, seller: x.listing && x.listing.account && x.listing.account.name, base: x.item && (x.item.baseType || x.item.typeLine) })).filter((x) => x.item && x.item.listingText);
    if (slot === 'Amulet') for (const x of items) x.item.listingText = unanoint(x.item.listingText);
    const out = items.length ? await engine.evalItems(items.flatMap((x) => slots.map((s) => ({ slot: s, text: fists ? stone.convertItem(x.item.listingText) : x.item.listingText })))) : [];
    const marks = notg.length ? lim.marks : lim.all; // what the search did not leave out
    const fresh = items.map((it, i) => {
      const judged = out.slice(i * slots.length, (i + 1) * slots.length).map((o, j) => o && o.ok ? { slot: slots[j], ...judge(o.before, o.after, { ignoreChaos: ci }) } : null).filter(Boolean);
      const best = verdict.best(judged);
      return best ? { ...tradeoff(best), price: it.price, icon: it.icon, seller: it.seller, base: it.base, text: it.item.listingText, ...(markLimited(it.item.listingText, marks) && { limit: markLimited(it.item.listingText, marks) }), ...(fists && { fists: stone.convertItem(it.item.listingText) }) } : null;
    })
      .filter(Boolean);
    fetched += items.length; done.push(...fresh);
    return fresh;
  };
  if (want.progress) afterBatch = async () => { const fresh = await judgeNew(); if (fresh.length) want.progress(fresh); };
  try {
    if (keep || !full) await sample();
    if (full) {
      const sampled = raw.length;
      matched = await everyMatch(keep ? better(keep.floors[keep.floors.length - 1]) : { status: { option: 'securable' }, filters: extra.filters, stats }, seen, raw);
      matched += sampled; // the cheap sample was read as well
    } else if (keep) {
      let got;
      for (const floor of keep.floors) {
        const next = await search({ query: better(floor), sort: { price: 'asc' } });
        if (next.tooComplex) break;
        got = next;
        if (got.total >= 20) break;
      }
      const ids = spread((got?.result || []).filter((id) => !seen.has(id)), 20);
      await listings(got, ids, raw);
    }
  } catch (e) {
    if (!raw.length) throw e;
    stopped = e.message; // what was read still counts
  }
  afterBatch = null;
  await judgeNew();
  const results = done.sort((a, b) => a.breaks.length - b.breaks.length || b.score - a.score);
  return { ok: true, auto, url, total: Math.max(matched, raw.length), stopped, read: results.length, fetched, spent: calls - calls0, results }; // all of them: the page shows the upgrades, so none may be cut before that
}
// One line per search in trade-log.txt beside the saved state (and on the console): how many requests it really sent
const LOG = STATE && require('path').join(require('path').dirname(STATE), 'trade-log.txt');
function note(line) {
  console.log(line);
  if (LOG) try { fs.appendFileSync(LOG, line + '\n'); } catch (_) { /* best effort */ }
}
function tradeLog(slot, mode, n, r, error) {
  const line = `${new Date().toISOString()} | ${slot} | ${mode} | ${n.search} searches, ${n.fetch} fetches, ${n.data} stat lists, ${n.memo} answered from memory | ${r ? `${r.fetched} listings read of ${r.total} matching, ${r.read} judged` : 'failed: ' + error}`;
  note(line);
}
async function find(engine, xml, slot, want = {}) {
  const t0 = { ...tally }, took = () => Object.fromEntries(Object.keys(tally).map((k) => [k, tally[k] - t0[k]]));
  let r, error = '';
  try { r = await findInner(engine, xml, slot, want); r.sent = took(); return r; } catch (e) { error = e.message; throw e; } finally { afterBatch = null; tradeLog(slot, want.quick ? 'quick' : 'full', took(), r, error); }
}
module.exports = { squireNear, fullRage, slotText, rate, parts, variants, limitedCheck, markLimited, status, find, waitFor, givenRes, keeps, judge, unanoint, tradeoff, rolls, bare, spread, activeBlock, amuletId, paced, sent, room, spent5, BUDGET };
