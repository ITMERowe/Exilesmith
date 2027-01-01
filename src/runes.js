'use strict';
// Which augment (rune, soul core, idol) to put in a socket. Path of Building's list says what each one gives on each kind of
// gear; every one the character can use is tried in the item itself, so the answer is measured, not a habit.
// Socketing over an augment replaces it and the old one is lost. One that came bound to its socket cannot be replaced.
const fs = require('fs'), path = require('path');
const verdict = require('../upgrade-checker/src/core/pobverdict.js'), stone = require('./stonefist.js'), { baseTags } = require('./obtainable.js');
const AUG = {};
let data = '';
try { data = fs.readFileSync(path.join(__dirname, '../engine/pob/Data/ModRunes.lua'), 'utf8'); } catch (e) { /* no Path of Building data: no augment advice */ }
for (const [, name, body] of data.matchAll(/^\t\["([^"]+)"\] = \{([\s\S]*?)\n\t\},/gm)) {
  const a = (AUG[name] = { kinds: [...body.matchAll(/^\t\t\["([^"]+)"\] = \{/gm)].map((m) => m[1]), req: Math.max(0, ...[...body.matchAll(/levelReq = (\d+)/g)].map((m) => +m[1])),
    limit: /\blimit = 1\b/.test(body) && ((body.match(/limitId = "([^"]+)"/) || [])[1] || name), bound: /isSocketBound = true/.test(body), type: (body.match(/type = "(\w+)"/) || [])[1] });
  a.gives = Object.fromEntries([...body.matchAll(/^\t\t\["([^"]+)"\] = \{([\s\S]*?)\n\t\t\},/gm)].map(([, kind, part]) => [kind, [...part.matchAll(/^\t{4}"(.+)",$/gm)].map((m) => m[1])]));
}

// Rage is a setting in Path of Building (find.js asNinja), so taking out the augment that feeds it shows no loss there: it stays.
// So does one that lets the item carry a modifier more: taking it out would take the modifier too
// and so does one the list does not know
const stays = (name) => name !== 'None' && (!AUG[name] || AUG[name].bound || Object.values(AUG[name].gives).flat().some((l) => /^(Gain \d+ Rage|Can have \d+ additional)\b/.test(l)));

const MIN = 0.5; // a smaller gain is not worth an augment
const PIECE = { Helmet: 'helmet', Gloves: 'gloves', Boots: 'boots', 'Body Armour': 'body armour' }, PIECES = Object.values(PIECE);
// shortcut: Path of Building cannot read that Amanamu's Gaze switches off your other movement speed, and a little Runic Ward
// multiplies its effective HP many times over, so neither is offered; take them back once it counts them right
const UNSOUND = /Runic Ward|^Other Modifiers to Movement Speed/;
// The owner's rule (engine/server.lua, ENOUGH_PEN): from 20% penetration more of it is never suggested.
// pen: the engine's "like" answer, by element
const overpens = (text, pen) => /Penetrate/.test(text) && (pen?.[(text.match(/(\w+) Resistance/) || [])[1]] || 0) >= 20;
// a belt has no armour of its own to increase, but Path of Building raises all of yours instead
const BELT = /increased Armour, Evasion and Energy Shield$/;
// The best tier of each augment the level can use. A weapon slot can hold any weapon, shield or focus: one that does not fit
// the item gives nothing and falls out when measured.
const fits = (kind, piece) => (piece ? kind === 'armour' || kind === piece : !PIECES.includes(kind));
// What a few uniques say about their own sockets: only one type of augment, or augments counted as on another piece of gear
function socketRules(slot, text) {
  const { itemLines } = require('./find.js'), lines = itemLines(text), kind = (s) => s.toLowerCase();
  const only = lines.map((l) => l.match(/^Only (Soul Cores|Runes) can be Socketed/)).filter(Boolean).map((m) => (m[1] === 'Runes' ? 'Rune' : 'SoulCore'))[0];
  const as = lines.map((l) => l.match(/^This item gains bonuses from Socketed Items as though it was (?:a )?(.+)$/)).filter(Boolean).map((m) => kind(m[1]))[0];
  const also = lines.map((l) => l.match(/^This item gains bonuses from Socketed Soul Cores as though it was also (?:a )?(.+)$/)).filter(Boolean).map((m) => kind(m[1]));
  return { only, as, also, own: !!(only || as || also.length) };
}
function candidates(slot, level, rules = {}, pen) {
  const piece = rules.as || PIECE[slot], best = {};
  for (const [name, a] of Object.entries(AUG)) {
    if (a.bound || a.req > level || (rules.only && a.type !== rules.only) || !a.kinds.some((k) => fits(k, piece) || (a.type === 'SoulCore' && rules.also?.includes(k))) || Object.entries(a.gives).some(([k, g]) => fits(k, piece) && g.some((l) => overpens(l, pen) || UNSOUND.test(l) || (slot === 'Belt' && BELT.test(l))))) continue;
    const family = name.replace(/^(Lesser|Greater|Perfect) /, '');
    if (!best[family] || a.req > AUG[best[family]].req) best[family] = name;
  }
  return Object.values(best);
}

// a worn item (find.js parts) with these augments in its sockets, as lines Path of Building reads
function lines(item, names) {
  let i = 0;
  const head = item.head.filter((l) => !l.includes('{rune}')).map((l) => (/^Rune: /.test(l) ? 'Rune: ' + names[i++] : item.unique ? l.replace(/^Rarity: RARE$/, 'Rarity: UNIQUE') : l));
  const at = head.findIndex((l) => /^Implicits: /.test(l));
  head[at] = 'Implicits: ' + (head.length - at - 1);
  return [...head, ...item.own];
}
// the build with that item rewritten. The saved rolls are counted by line, so they are written into the lines (parts did that)
// and the list of rolls is left out: changing an augment's lines would otherwise hand every roll to the wrong modifier.
function inBuild(xml, saved, item, names) {
  return xml.replace(saved, () => saved.slice(0, saved.indexOf('>') + 1) + '\n' + lines(item, names).map((l) => l.replace(/&/g, '&amp;').replace(/</g, '&lt;')).join('\n') + '\n');
}
// Runic Meridians (a Martial Artist passive) tattoos five rune sockets on the body: they hold runes only and count toward a rune's limit
const MERIDIANS = 39552, TATTOOS = ['Helmet Rune #1', 'Body Armour Rune #1', 'Body Armour Rune #2', 'Gloves Rune #1', 'Boots Rune #1'];
function tattoos(xml) {
  const { activeBlock, taken } = require('./find.js');
  if (!taken(xml, MERIDIANS)) return [];
  const tags = xml.slice(...activeBlock(xml, 'ItemSet', 'Items', 'activeItemSet')).match(/<RuneSlot\b[^<>]*>/g) || [];
  return TATTOOS.map((slot) => ({ slot, rune: ((tags.find((t) => t.includes(`slotName="${slot}"`)) || '').match(/\bruneName="([^"]*)"/) || [, 'None'])[1].replace(/&apos;/g, "'").replace(/&amp;/g, '&') }));
}
function tattooed(xml, slot, rune) {
  const { activeBlock } = require('./find.js'), [from, to] = activeBlock(xml, 'ItemSet', 'Items', 'activeItemSet');
  const set = xml.slice(from, to).replace(/<RuneSlot\b[^<>]*>/g, (t) => (t.includes(`slotName="${slot}"`) ? '' : t));
  return xml.slice(0, from) + set.replace(/^<ItemSet\b[^<>]*>/, (t) => `${t}<RuneSlot runeName="${rune.replace(/&/g, '&amp;').replace(/'/g, '&apos;')}" slotName="${slot}"/>`) + xml.slice(to);
}
// the augments in every other slot: a Limited one can be worn once
function wornElse(xml, slot) {
  const { activeBlock } = require('./find.js'); // find.js needs this file too
  return tattoos(xml).filter((t) => t.slot !== slot).map((t) => t.rune).concat((xml.slice(...activeBlock(xml, 'ItemSet', 'Items', 'activeItemSet')).match(/<Slot\b[^<>]*>/g) || []).flatMap((tag) => {
    const name = (tag.match(/\bname="([^"]*)"/) || [])[1], id = (tag.match(/\bitemId="([1-9]\d*)"/) || [])[1], at = id && name !== slot ? xml.search(new RegExp(`<Item id="${id}"[^<>]*>`)) : -1;
    return at < 0 ? [] : [...xml.slice(at, xml.indexOf('</Item>', at)).matchAll(/^\s*Rune: (.+?)\s*$/gm)].map((m) => m[1].replace(/&apos;/g, "'").replace(/&amp;/g, '&'));
  }));
}

// The augments worth most in one item: each tried in the item itself, then socket by socket, every step counted with the
// ones before it. judge(before, after) is the app's verdict. order: an earlier answer's ranking, to skip trying them all again.
// now: what the sockets hold; write(names): the item's text with those in them; run: evalItems
async function bestRunes(run, slot, now, write, { level, elsewhere = [], judge, order, rules, pen }) {
  const open = now.map((_, i) => i).filter((i) => !stays(now[i]));
  if (!open.length) return null;
  const read = async (sets) => (await run(sets.map((names) => ({ slot, text: write(names) })))).map((o) => (o && o.ok ? o : null));
  const [base] = await read([now]);
  if (!base) return null;
  const put = (set, i, name) => set.map((n, k) => (k === i ? name : n));
  if (!order) {
    // every candidate in one socket, the others as they are: what each is worth to this item
    const names = candidates(slot, level, rules, pen), out = await read(names.map((n) => put(now, open[0], n)));
    order = names.map((n, i) => ({ n, j: out[i] && judge(base.after, out[i].after) })).filter((x) => x.j && !x.j.breaks.length).sort((a, b) => b.j.score - a.j.score).slice(0, 8).map((x) => x.n);
  }
  let set = now, best = base, left = open;
  while (left.length) {
    const spots = left.filter((i, n) => left.findIndex((k) => set[k] === set[i]) === n); // sockets holding the same augment are the same try
    const tries = spots.flatMap((i) => order.filter((n) => n !== set[i] && !(AUG[n].limit && [...elsewhere, ...set.filter((_, k) => k !== i)].some((m) => AUG[m]?.limit === AUG[n].limit))).slice(0, 4).map((n) => ({ i, set: put(set, i, n) })));
    const out = await read(tries.map((t) => t.set));
    let win = null;
    out.forEach((o, n) => {
      const j = o && judge(best.after, o.after);
      // a swap in your own item must cost nothing: no break, neither damage nor effective HP down 1%
      if (j && !j.breaks.length && j.score >= MIN && !(j.dps.pct <= -1) && !(j.ehp.pct <= -1) && (!win || j.score > win.j.score)) win = { ...tries[n], j, o };
    });
    if (!win) break;
    set = win.set; best = win.o; left = left.filter((i) => i !== win.i);
  }
  const j = judge(base.after, best.after);
  return { now, set, order, base: base.after, j, after: best.after, changed: set.join('\n') !== now.join('\n'), score: j.score, dps: j.dps.pct || 0, ehp: j.ehp.pct || 0, res: j.resGain || 0 };
}
// a trade listing: what each of its sockets holds
const held = (it) => ((it && it.sockets) || []).map((_, i) => ((it.socketedItems || []).find((s) => s.socket === i) || {}).typeLine || 'None');
// its text with these augments in the sockets instead
function inListing(text, names) {
  const kept = text.split('\n').filter((l) => !/ \(rune\)$/.test(l)).join('\n').replace(/(--------\n)+/g, '--------\n');
  return kept.replace('\n--------\n', () => `\n--------\nSockets: ${names.map(() => 'S').join(' ')}\n${names.map((n) => 'Rune: ' + n).join('\n')}\n--------\n`);
}
const sub = (a, b) => { const out = a.slice(); for (const x of b) { const i = out.indexOf(x); if (i >= 0) out.splice(i, 1); } return out; };
// what better augments would add to each listing, on top of what it does with its own (asListed: its numbers as sold)
// shortcut: all are tried in the first listing and the best eight of those in the rest; rank per base type if picks look odd
function listingRunes(run, xml, slot, judge, pen) {
  const level = Number((xml.match(/<Build\b[^<>]*?\blevel="(\d+)"/) || [])[1]) || 100, elsewhere = wornElse(xml, slot);
  let order;
  return async (text, now, asListed) => {
    if (!now.length || now.some((n) => n !== 'None' && !AUG[n])) return undefined;
    const rules = socketRules(slot, text); // one with rules of its own gets its own ranking
    const r = await bestRunes(run, slot, now, (names) => inListing(text, names), { level, elsewhere, judge, rules, pen, order: rules.own ? undefined : order });
    // written back with its own augments it must be the listing it was, or the gain would be made up
    const same = r && ['CombinedDPS', 'TotalEHP'].every((k) => Math.abs((r.base[k] || 0) - (asListed[k] || 0)) <= 0.001 * Math.abs(asListed[k] || 0));
    if (!same) return undefined;
    if (!rules.own) order = r.order;
    return r.changed && r.score >= MIN ? { ...r.j, in: sub(r.set, now), out: sub(now, r.set) } : undefined;
  };
}

const SLOTS = ['Weapon 1', 'Weapon 2', 'Helmet', 'Body Armour', 'Gloves', 'Boots', 'Belt'], KIND = { SoulCore: 'Soul core', AbyssalEye: 'Abyssal eye' };
// Every item of the set in use. The item that gains most is changed first, written into the build, and the rest are measured
// again with it in place: two pieces that fix the same resistance are not both advised, and a Limited augment goes in once.
async function advice(engine, xml, pen, banner) {
  const { slotText, parts, judge } = require('./find.js');
  const level = Number((xml.match(/<Build\b[^<>]*?\blevel="(\d+)"/) || [])[1]) || 100;
  const first = (await engine.loadBuild(xml)).stats || {}, opts = { ignoreChaos: verdict.hasCI(first), banner }, jd = (a, b) => judge(a, b, opts);
  const picks = [], orders = {};
  let cur = xml, last = first, left = [...SLOTS.filter((s) => !(s === 'Gloves' && stone.has(xml))), ...tattoos(xml).map((t) => t.slot)];
  while (left.length) {
    let win = null;
    for (const slot of left.slice()) {
      const ink = tattoos(cur).find((t) => t.slot === slot);
      if (ink) { // the engine takes a tattoo's rune by name
        const r = await bestRunes((x) => engine.evalItems(x), slot, [ink.rune], ([name]) => name, { level, elsewhere: wornElse(cur, slot), judge: jd, pen, order: orders[slot], rules: { only: 'Rune', as: slot.replace(/ Rune #\d$/, '').toLowerCase() } });
        if (!r) { left = left.filter((s) => s !== slot); continue; }
        orders[slot] = r.order;
        if (r.changed && r.score >= MIN && (!win || r.score > win.score)) win = { slot, ink, item: { head: ['', `${slot.replace(/ Rune #\d$/, '')} tattoo`] }, rules: { as: slot.replace(/ Rune #\d$/, '').toLowerCase(), also: [] }, ...r };
        continue;
      }
      const saved = slotText(cur, slot), rules = socketRules(slot, saved), item = (slot !== 'Belt' || rules.as) && saved && parts(saved);
      const r = item && await bestRunes((x) => engine.evalItems(x), slot, item.head.filter((l) => /^Rune: /.test(l)).map((l) => l.slice(6)), (names) => lines(item, names).join('\n'), { level, elsewhere: wornElse(cur, slot), judge: jd, pen, order: orders[slot], rules });
      if (!r) { left = left.filter((s) => s !== slot); continue; }
      orders[slot] = r.order;
      if (r.changed && r.score >= MIN && (!win || r.score > win.score)) win = { slot, saved, item, rules, ...r };
    }
    if (!win) break;
    cur = win.ink ? tattooed(cur, win.slot, win.set[0]) : inBuild(cur, win.saved, win.item, win.set);
    left = left.filter((s) => s !== win.slot);
    last = (await engine.loadBuild(cur)).stats || {};
    // its line on this kind of item, as Path of Building picks it: the base's own type when the list names it, else what it gives any such gear
    const base = baseTags(win.item.head), broad = win.rules.as ? 'armour' : !base ? 'weapon' : base.has('armour') ? 'armour' : /^(wand|staff|sceptre)$/.test(base.type) ? 'caster' : 'weapon';
    const gives = (a) => (a && (a.gives[win.rules.as || PIECE[win.slot] || base?.type] || a.gives[win.rules.also.find((k) => a.type === 'SoulCore' && a.gives[k])] || a.gives[broad] || a.gives[a.kinds[0]])) || [];
    picks.push({ slot: win.slot, item: win.item.head[1], out: sub(win.now, win.set).map((name) => ({ name, gives: gives(AUG[name]) })), in: sub(win.set, win.now).map((name) => ({ name, kind: KIND[AUG[name].type] || AUG[name].type, level: AUG[name].req, limited: !!AUG[name].limit, gives: gives(AUG[name]) })),
      score: Math.round(win.score * 10) / 10, dps: Math.round(win.dps * 10) / 10, ehp: Math.round(win.ehp * 10) / 10, res: win.res });
  }
  const all = picks.length ? jd(first, last) : null;
  return { ok: true, picks, total: all && { score: Math.round(all.score * 10) / 10, dps: Math.round((all.dps.pct || 0) * 10) / 10, ehp: Math.round((all.ehp.pct || 0) * 10) / 10 } };
}
module.exports = { overpens, tattoos, tattooed, wornElse, AUG, socketRules, stays, candidates, lines, inBuild, held, inListing, listingRunes, advice };
