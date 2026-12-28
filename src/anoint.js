// Ranks Path of Building's anoint results against the anointment the amulet has now.
'use strict';
const { amuletId, itemLines, slotText } = require('./find.js');

const anointNames = (xml) => {
  const id = amuletId(xml);
  const item = id && xml.match(new RegExp(`<Item id="${id}"[^>]*>[\\s\\S]*?</Item>`));
  return item ? [...item[0].matchAll(/\{enchant\}Allocates ([^\r\n<]+)/g)].map((m) => m[1].trim().replace(/&apos;/g, "'")) : [];
};

// numbers worth telling about that neither damage nor effective HP can show
const OTHER = { FrenzyChargesMax: 'max Frenzy Charges', PowerChargesMax: 'max Power Charges', EnduranceChargesMax: 'max Endurance Charges', MaximumRage: 'maximum Rage',
  LifeLeechGainRate: 'life leech per second', LifeRegenRecovery: 'life regeneration per second', ManaRegenRecovery: 'mana regeneration per second', MovementSpeedMod: '% movement speed', SpiritUnreserved: 'free Spirit' };
const changes = (a, b) => Object.entries(OTHER).map(([k, label]) => {
  const d = Math.round(((b[k] || 0) - (a[k] || 0)) * (k === 'MovementSpeedMod' ? 100 : 1));
  return d ? `${d > 0 ? '+' : ''}${d} ${label}` : null;
}).filter(Boolean);

const rank1 = (x) => Math.min(...x.changes.map((c) => Object.values(OTHER).findIndex((label) => c.endsWith(label))));

// damage counts 0.6, effective HP 0.4, the same split the gear search uses
// held: every notable the amulet gives already, for one that holds several
function rank(r, now, held = now) {
  const key = r.before.FullDPS > 0 ? 'FullDPS' : r.before.MinionDPS > 0 ? 'MinionDPS' : 'CombinedDPS';
  const cur = r.results.find((x) => x.name === now[0]);
  const base = cur ? cur.after : r.before;
  const pc = (a, b) => (a > 0 ? Math.round((b / a - 1) * 1000) / 10 : 0);
  const list = r.results.filter((x) => x !== cur && !held.includes(x.name)).map((x) => ({
    name: x.name, stats: x.stats, recipe: x.recipe, dps: pc(base[key], x.after[key]), ehp: pc(base.TotalEHP, x.after.TotalEHP),
    mana: Math.round((x.after.Mana || 0) - (base.Mana || 0)), spirit: Math.round((x.after.Spirit || 0) - (base.Spirit || 0)), habit: x.habit || 0,
  })).map((x) => ({ ...x, score: 0.6 * x.dps + 0.4 * x.ehp }))
    // an upgrade, or a trade that costs little of the other side
    .filter((x) => x.score >= 0.5 && x.dps >= -5 && x.ehp >= -15)
    // what top builds like this one take counts for up to half more
    .sort((a, b) => b.score * (1 + 0.5 * b.habit) - a.score * (1 + 0.5 * a.habit));
  const unscored = r.results.filter((x) => x !== cur && !held.includes(x.name) && Math.abs(pc(base[key], x.after[key])) < 0.5 && Math.abs(pc(base.TotalEHP, x.after.TotalEHP)) < 0.5)
    .map((x) => ({ name: x.name, changes: changes(base, x.after) })).filter((x) => x.changes.some((c) => c[0] === '+'))
    // charges and Rage first: regeneration has the longest tail and matters least
    .sort((a, b) => rank1(a) - rank1(b));
  // the five best, and always the best damage one, so defence doesn't crowd it out
  const top = list.slice(0, 5), hit = [...list].sort((a, b) => b.dps - a.dps)[0];
  if (hit && hit.dps >= 1 && !top.includes(hit)) top[4] = hit;
  return { ok: true, set: r.set, skill: r.skill, now: now[0] || null, nowStats: cur ? cur.stats : null,
    // what the current one is worth on its own, which replacing it gives up
    nowWorth: cur ? { dps: pc(r.before[key], cur.after[key]), ehp: pc(r.before.TotalEHP, cur.after.TotalEHP) } : null, checked: r.checked, total: r.total, list: top, unscored: unscored.slice(0, 8), unscoredTotal: unscored.length };
}

// how many more an amulet could hold, when it holds more than one
const anointRoom = (xml) => {
  const n = Number((itemLines(slotText(xml, 'Amulet')).join('\n').match(/^Can have (\d+) additional Instilled Modifier/m) || [])[1]) || 0;
  return n ? Math.max(0, 1 + n - anointNames(xml).length) : 0;
};

module.exports = { rank, anointNames, anointRoom };
