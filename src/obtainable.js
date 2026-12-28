// What a stat realistically rolls for a character of this level: the middle of the best tier whose level the
// character has reached, read from Path of Building's own modifier list. A stat's two best tiers are left out: one such
// roll can be bought, a whole item of them can't, so they would make every good item look poor.
const fs = require('fs'), path = require('path');
const DATA = path.join(__dirname, '..', 'engine', 'pob', 'Data'), MODS = path.join(DATA, 'ModItem.lua');
const key = (t) => t.replace(/ \(Local\)$/i, '').replace(/\(-?[\d.]+--?[\d.]+\)/g, '#').replace(/[+-]?\d+(\.\d+)?/g, '#').toLowerCase().replace(/[^a-z#]+/g, ' ').trim();
const OTHER = /^(ring|amulet|belt|helmet|gloves|boots|body_armour|shield|focus|quiver|armour)$|_(armour|shield)$|^(default|genesis_tree)/;
const TAGS = { Ring: /^ring$/, Amulet: /^amulet$/, Belt: /^belt$/, Helmet: /^helmet$|armour$/, Gloves: /^gloves$|armour$/, Boots: /^boots$|armour$/, 'Body Armour': /armour$/ };
let table, bases;
// the tags of an item's base (a dagger, dex and int boots): they decide which modifiers and tiers it can roll
function baseTags(lines) {
  if (!bases) {
    bases = new Map();
    for (const f of fs.readdirSync(path.join(DATA, 'Bases'))) {
      for (const m of fs.readFileSync(path.join(DATA, 'Bases', f), 'utf8').matchAll(/\bname = "([^"]+)",(?:\s*type = "([^"]+)",)?[\s\S]*?\btags = \{([^}]*)\}/g)) bases.set(m[1], Object.assign(new Set(m[3].match(/\w+(?= = true)/g)), { type: (m[2] || '').toLowerCase() }));
    }
  }
  const named = lines.find((l) => bases.has(l));
  if (named) return bases.get(named);
  // a magic item carries its base inside its name
  const inside = [...bases.keys()].filter((b) => lines.slice(0, 3).some((l) => l.includes(b))).sort((a, b) => b.length - a.length)[0];
  return inside && bases.get(inside);
}
function load() {
  table = new Map();
  for (const line of fs.readFileSync(MODS, 'utf8').split('\n')) {
    const m = line.match(/affix = "[^"]*", "([^"]+)", statOrder = \{[^}]*\}, level = (\d+),.*?weightKey = \{([^}]*)\}, weightVal = \{([^}]*)\}/); // one-stat modifiers
    if (!m) continue;
    const on = m[4].split(',').map(Number), keys = m[3].match(/[a-z_0-9]+/g) || [], tags = keys.filter((_, i) => on[i] > 0);
    if (!tags.length) continue;
    const mids = [...m[1].matchAll(/\((-?[\d.]+)-(-?[\d.]+)\)|(\d+(?:\.\d+)?)/g)].map((r) => (r[3] ? Number(r[3]) : (Number(r[1]) + Number(r[2])) / 2));
    if (!mids.length) continue;
    const k = key(m[1]);
    (table.get(k) || table.set(k, []).get(k)).push({ level: Number(m[2]), tags, keys, on, roll: mids.reduce((a, b) => a + b) / mids.length });
  }
}
// a number to use; null when this slot can't have it at this level; undefined when the list doesn't know the stat
function obtainable(slot, text, level, tags) {
  if (!table) load();
  const base = slot.replace(/ (\d|Swap|Set 3)$/, '').replace(/^Weapon \d$/, 'Weapon');
  const fits = TAGS[base] ? (t) => TAGS[base].test(t) : slot.startsWith('Weapon') ? (t) => !OTHER.test(t) || (/ 2/.test(slot) && /shield|focus|quiver/.test(t)) : () => true;
  const all = table.get(key(text));
  if (!all) return undefined;
  // as the game does it: the first of a tier's tags that the base has decides whether it can roll
  const tiers = all.filter((t) => (tags ? t.on[t.keys.findIndex((k) => tags.has(k))] > 0 : t.tags.some(fits)));
  if (!tiers.length) return tags ? null : undefined;
  tiers.sort((a, b) => a.level - b.level);
  const best = tiers.slice(0, Math.max(1, tiers.length - 2)).filter((t) => t.level <= level).pop();
  return best ? best.roll : null;
}
module.exports = { obtainable, baseTags };
