// The upgrade finder, after upgrade-checker (GPL-3.0, src/features/pob.js): PoB works out which stats matter for your build
// (resistances you're short of first), then every listing read from the trade site is judged in your build.
// shortcut: cheapest 20 matches only, because weighted search needs a signed-in session.
'use strict';
const { listingToItem } = require('../upgrade-checker/src/core/listing.js');
const { buildStatIndex } = require('../upgrade-checker/src/core/trade/stats.js');
const verdict = require('../upgrade-checker/src/core/pobverdict.js');
const API = 'https://www.pathofexile.com/api/trade2', LEAGUE = 'Conquerors of Wraeclast';

let last = 0, statIndex = null;
// one request at a time, spaced out; anything but success stops the search (no retries, no working around a block)
async function call(path, body) {
  await new Promise((r) => setTimeout(r, Math.max(0, last + 1500 - Date.now())));
  last = Date.now();
  const r = await fetch(API + path, { method: body ? 'POST' : 'GET', headers: { 'User-Agent': 'poe-build-viewer', ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) });
  const j = await r.json().catch(() => null);
  if (r.status === 429) throw new Error(`The trade site asks to slow down. Try again in ${r.headers.get('retry-after') || 'a few'} seconds.`);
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

// the resistance the item now in a slot gives, which leaves with it
function givenRes(xml, slot, el) {
  const block = xml.slice(...activeBlock(xml, 'ItemSet', 'Items', 'activeItemSet'));
  const tag = (block.match(/<Slot\b[^<>]*>/g) || []).find((t) => t.includes(`name="${slot}"`));
  const id = tag && (tag.match(/\bitemId="([1-9]\d*)"/) || [])[1];
  const at = id ? xml.search(new RegExp(`<Item id="${id}"[^<>]*>`)) : -1;
  if (at < 0) return 0;
  const text = xml.slice(at, xml.indexOf('</Item>', at));
  // a saved roll is either "+33%" or a range "+(36-40)%" with its place in the range in {range:0.75}
  return text.split('\n').reduce((sum, line) => {
    const m = line.match(/\+\(?(\d+)(?:-(\d+)\))?% to ([A-Za-z ]+?) Resistances?/);
    if (!m || !(m[3].includes(el) || /all Elemental/i.test(m[3]))) return sum;
    const at = Number((line.match(/\{range:([\d.]+)\}/) || [])[1] ?? 0.5);
    return sum + Math.round(Number(m[1]) + (Number(m[2] ?? m[1]) - Number(m[1])) * at);
  }, 0);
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
  const key = (pq.modWeights || []).filter((m) => m.id.startsWith('explicit.') && m.weight > 0 && names.has(m.id) && rolls(slot, names.get(m.id)) && !/ and .*(Resistances|Strength|Dexterity|Intelligence)/.test(names.get(m.id))).sort((a, b) => b.mean - a.mean)
    .sort((a, b) => isShort(b) - isShort(a)).slice(0, 10)
    .map((m) => ({ id: m.id, text: names.get(m.id), min: Math.max(1, Math.floor(0.5 * m.mean / m.weight)) }));
  return (cache = { xml, slot, st, all, key });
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
  const price = extra.filters.trade_filters?.filters?.price;
  if (price && r.total > 100) for (const part of [1 / 3, 2 / 3]) {
    const filters = JSON.parse(JSON.stringify(extra.filters));
    filters.trade_filters.filters.price.min = Math.max(1, Math.round(price.max * part));
    const got = await search({ query: { status: { option: 'securable' }, filters, stats }, sort: { price: part > 0.5 ? 'desc' : 'asc' } }).catch(() => null); // the top band from the budget down
    if (got && got.result && got.result.length) bands.push(got);
  }
  const raw = [], seen = new Set();
  for (const s of bands) {
    const ids = spread(s.result.filter((id) => !seen.has(id)), Math.ceil(20 / bands.length));
    for (const id of ids) seen.add(id);
    for (let i = 0; i < ids.length; i += 10) raw.push(...(await listings(s, ids.slice(i, i + 10))));
  }
  const items = raw.filter(Boolean).map((x) => ({ item: listingToItem(x, slot.replace(/ (Swap|Set 3)$/, '').replace(/ \d$/, '')), price: x.listing && x.listing.price, icon: x.item && x.item.icon, seller: x.listing && x.listing.account && x.listing.account.name, base: x.item && (x.item.baseType || x.item.typeLine) })).filter((x) => x.item && x.item.listingText);
  if (slot === 'Amulet') for (const x of items) x.item.listingText = unanoint(x.item.listingText);
  // only the slot asked about: a ring for one finger says nothing about replacing the other
  const slots = [slot];
  const out = items.length ? await engine.evalItems(items.flatMap((x) => slots.map((s) => ({ slot: s, text: x.item.listingText })))) : [];
  const ci = verdict.hasCI(st);
  const results = items.map((it, i) => {
    const judged = out.slice(i * slots.length, (i + 1) * slots.length).map((o, j) => o && o.ok ? { slot: slots[j], ...judge(o.before, o.after, { ignoreChaos: ci }) } : null).filter(Boolean);
    const best = verdict.best(judged);
    return best ? { ...tradeoff(best), price: it.price, icon: it.icon, seller: it.seller, base: it.base, text: it.item.listingText } : null;
  })
    .filter(Boolean)
    .sort((a, b) => a.breaks.length - b.breaks.length || b.score - a.score);
  return { ok: true, auto, url, total: r.total, read: results.length, fetched: items.length, results }; // all of them: the page shows the upgrades, so none may be cut before that
}
module.exports = { find, givenRes, judge, unanoint, tradeoff, rolls, bare, spread, activeBlock, amuletId };
