// The upgrade finder, after upgrade-checker (GPL-3.0, src/features/pob.js): PoB works out which stats matter for your build
// (resistances you're short of first), then every listing read from the trade site is judged in your build.
// shortcut: cheapest 20 matches only, because weighted search needs a signed-in session.
'use strict';
const { listingToItem } = require('../upgrade-checker/src/core/listing.js');
const { buildStatIndex } = require('../upgrade-checker/src/core/trade/stats.js');
const verdict = require('../upgrade-checker/src/core/pobverdict.js');
const stone = require('./stonefist.js');
const API = 'https://www.pathofexile.com/api/trade2', LEAGUE = 'Conquerors of Wraeclast';

let last = 0, statIndex = null;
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
let blocked = 0; // nothing is sent while the site has told us to stay away
// one request at a time, spaced out; anything but success stops the search (no retries, no working around a block)
async function call(path, body) {
  const slow = (s) => new Error(`The trade site asks to slow down. Try again in ${s} seconds.`);
  if (blocked > Date.now()) throw slow(Math.ceil((blocked - Date.now()) / 1000));
  const kind = path.split('/')[1];
  await new Promise((r) => setTimeout(r, Math.max(0, last + 1500 - Date.now(), (hold[kind] || 0) - Date.now(), paced(Date.now()))));
  last = Date.now();
  if (sent.push(last) > BURST) sent.shift();
  const r = await fetch(API + path, { method: body ? 'POST' : 'GET', headers: { 'User-Agent': 'poe-build-viewer', ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) });
  hold[kind] = Date.now() + waitFor(r.headers);
  const j = await r.json().catch(() => null);
  if (r.status === 429) { const s = Number(r.headers.get('retry-after')) || 60; blocked = Date.now() + s * 1000; throw slow(s); }
  if (j && j.error && /complex/i.test(j.error.message)) return { tooComplex: true };
  if (!r.ok || !j) throw new Error(`The trade site refused the request (${r.status}${j && j.error ? ': ' + j.error.message : ''}).`);
  return j;
}
const search = (body) => call(`/search/poe2/${encodeURIComponent(LEAGUE)}`, body);
const listings = async (s, ids) => (await call(`/fetch/${ids.join(',')}?query=${s.id}&realm=poe2`)).result || [];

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
  const pq = await engine.makeQuery({ slot, weights: [{ stat: dmg, weightMult: 0.6 }, { stat: 'TotalEHP', weightMult: 0.4 }] });
  const parsed = typeof pq.query === 'string' ? JSON.parse(pq.query) : pq.query;
  const all = parsed.query || parsed;
  const short = ['Fire', 'Cold', 'Lightning'].filter((e) => Math.max(st[`${e}Resist`], st[`${e}ResistTotal`] ?? -Infinity) - givenRes(xml, slot, e) < (st[`${e}ResistMax`] || 75) - 0.5);

  // upgrade-checker's signed-out rule (trade/queries.js countOnly): N of your key stats at half a good roll or better.
  // PoB gives each stat's typical gain ("mean") and gain per point ("weight"), so mean/weight is a typical roll.
  statIndex = statIndex || buildStatIndex(await call('/data/stats'));
  const names = new Map(statIndex.all.map((e) => [e.id, e.text]));
  const isShort = (m) => +short.some((e) => names.get(m.id) === `#% to ${e} Resistance`);
  const key = slot === 'Gloves' && stone.has(xml) ? await stoneKey(engine, xml) : (pq.modWeights || []).filter((m) => m.id.startsWith('explicit.') && m.weight > 0 && names.has(m.id) && rolls(slot, names.get(m.id)) && !/ and .*(Resistances|Strength|Dexterity|Intelligence)/.test(names.get(m.id))).sort((a, b) => b.mean - a.mean)
    .sort((a, b) => isShort(b) - isShort(a)).slice(0, 10)
    .map((m) => ({ id: m.id, text: names.get(m.id), min: Math.max(1, Math.floor(0.5 * m.mean / m.weight)) }));
  return (cache = { xml, slot, st, all, key });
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
const MOST = 300;
// Every listing a search matches. The site returns 100 ids at most, so a bigger weapon search is cut into
// damage bands (strongest first); anything else is read from both price ends.
async function everyMatch(query, seen, raw) {
  const ask = (filters, order = 'asc') => search({ query: { ...query, filters }, sort: { price: order } });
  const read = async (s) => {
    const ids = s.result.filter((id) => !seen.has(id)).slice(0, Math.max(0, MOST - raw.length));
    for (let i = 0; i < ids.length; i += 10) { for (const id of ids.slice(i, i + 10)) seen.add(id); raw.push(...(await listings(s, ids.slice(i, i + 10)))); }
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
async function find(engine, xml, slot, want = {}) {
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
  const auto = !picked.length;
  // "at least N of the best five": start strict, loosen while there is too little to choose from
  const ladder = auto ? [[5, 4], [5, 3], [5, 2], [5, 1], [3, 1]] : [[0, 0]];
  let r, stats;
  for (const [size, need] of ladder) {
    const top = key.slice(0, size).map((k) => ({ id: k.id, value: { min: k.min } }));
    const next = [...base, ...(top.length ? [{ type: 'count', value: { min: Math.min(need, top.length) }, filters: top }] : [])];
    const got = await search({ query: { status: { option: 'securable' }, filters: extra.filters, stats: next }, sort: { price: 'asc' } });
    if (got.tooComplex) continue;
    r = got; stats = next;
    if (r.total >= 20) break;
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
      for (let i = 0; i < ids.length; i += 10) raw.push(...(await listings(s, ids.slice(i, i + 10))));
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
    return { status: { option: 'securable' }, filters, stats: all2.length ? [{ type: 'and', filters: all2 }] : [] };
  };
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
      for (let i = 0; i < ids.length; i += 10) raw.push(...(await listings(got, ids.slice(i, i + 10))));
    }
  } catch (e) {
    if (!raw.length) throw e;
    stopped = e.message; // what was read still counts
  }
  const items = raw.filter(Boolean).map((x) => ({ item: listingToItem(x, slot.replace(/ (Swap|Set 3)$/, '').replace(/ \d$/, '')), price: x.listing && x.listing.price, icon: x.item && x.item.icon, seller: x.listing && x.listing.account && x.listing.account.name, base: x.item && (x.item.baseType || x.item.typeLine) })).filter((x) => x.item && x.item.listingText);
  if (slot === 'Amulet') for (const x of items) x.item.listingText = unanoint(x.item.listingText);
  // only the slot asked about: a ring for one finger says nothing about replacing the other
  const slots = [slot];
  const out = items.length ? await engine.evalItems(items.flatMap((x) => slots.map((s) => ({ slot: s, text: fists ? stone.convertItem(x.item.listingText) : x.item.listingText })))) : [];
  const ci = verdict.hasCI(st);
  const results = items.map((it, i) => {
    const judged = out.slice(i * slots.length, (i + 1) * slots.length).map((o, j) => o && o.ok ? { slot: slots[j], ...judge(o.before, o.after, { ignoreChaos: ci }) } : null).filter(Boolean);
    const best = verdict.best(judged);
    return best ? { ...tradeoff(best), price: it.price, icon: it.icon, seller: it.seller, base: it.base, text: it.item.listingText, ...(fists && { fists: stone.convertItem(it.item.listingText) }) } : null;
  })
    .filter(Boolean)
    .sort((a, b) => a.breaks.length - b.breaks.length || b.score - a.score);
  return { ok: true, auto, url, total: Math.max(matched, raw.length), stopped, read: results.length, fetched: items.length, results }; // all of them: the page shows the upgrades, so none may be cut before that
}
module.exports = { find, waitFor, givenRes, keeps, judge, unanoint, tradeoff, rolls, bare, spread, activeBlock, amuletId, paced, sent };
