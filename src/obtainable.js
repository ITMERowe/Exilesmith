// What a stat realistically rolls for a character of this level: the middle of the best tier whose level the
// character has reached, read from Path of Building's own modifier list.
const fs = require('fs'), path = require('path');
const MODS = path.join(__dirname, '..', 'engine', 'pob', 'Data', 'ModItem.lua');
const key = (t) => t.replace(/ \(Local\)$/i, '').replace(/\(-?[\d.]+--?[\d.]+\)/g, '#').replace(/[+-]?\d+(\.\d+)?/g, '#').toLowerCase().replace(/[^a-z#]+/g, ' ').trim();
const OTHER = /^(ring|amulet|belt|helmet|gloves|boots|body_armour|shield|focus|quiver|armour)$|_(armour|shield)$|^(default|genesis_tree)/;
const TAGS = { Ring: /^ring$/, Amulet: /^amulet$/, Belt: /^belt$/, Helmet: /^helmet$|armour$/, Gloves: /^gloves$|armour$/, Boots: /^boots$|armour$/, 'Body Armour': /armour$/ };
let table;
function load() {
  table = new Map();
  for (const line of fs.readFileSync(MODS, 'utf8').split('\n')) {
    const m = line.match(/affix = "[^"]*", "([^"]+)", statOrder = \{[^}]*\}, level = (\d+),.*?weightKey = \{([^}]*)\}, weightVal = \{([^}]*)\}/); // one-stat modifiers
    if (!m) continue;
    const on = m[4].split(',').map(Number), tags = (m[3].match(/[a-z_0-9]+/g) || []).filter((_, i) => on[i] > 0);
    if (!tags.length) continue;
    const mids = [...m[1].matchAll(/\((-?[\d.]+)-(-?[\d.]+)\)|(\d+(?:\.\d+)?)/g)].map((r) => (r[3] ? Number(r[3]) : (Number(r[1]) + Number(r[2])) / 2));
    if (!mids.length) continue;
    const k = key(m[1]);
    (table.get(k) || table.set(k, []).get(k)).push({ level: Number(m[2]), tags, roll: mids.reduce((a, b) => a + b) / mids.length });
  }
}
// a number to use; null when this slot can't have it at this level; undefined when the list doesn't know the stat
function obtainable(slot, text, level) {
  if (!table) load();
  const base = slot.replace(/ (\d|Swap|Set 3)$/, '').replace(/^Weapon \d$/, 'Weapon');
  const fits = TAGS[base] ? (t) => TAGS[base].test(t) : slot.startsWith('Weapon') ? (t) => !OTHER.test(t) || (/ 2/.test(slot) && /shield|focus|quiver/.test(t)) : () => true;
  const tiers = (table.get(key(text)) || []).filter((t) => t.tags.some(fits));
  if (!tiers.length) return undefined;
  const best = tiers.filter((t) => t.level <= level).sort((a, b) => b.level - a.level)[0];
  return best ? best.roll : null;
}
module.exports = { obtainable };
