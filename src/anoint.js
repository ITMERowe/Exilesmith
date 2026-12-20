// Ranks Path of Building's anoint results against the anointment the amulet has now.
'use strict';

const anointNames = (xml) => {
  const id = ((xml.match(/<Slot [^>]*name="Amulet"[^>]*>/) || [''])[0].match(/itemId="(\d+)"/) || [])[1];
  const item = id && xml.match(new RegExp(`<Item id="${id}"[^>]*>[\\s\\S]*?</Item>`));
  return item ? [...item[0].matchAll(/\{enchant\}Allocates ([^\r\n<]+)/g)].map((m) => m[1].trim().replace(/&apos;/g, "'")) : [];
};

// damage counts 0.6, effective HP 0.4, the same split the gear search uses
function rank(r, now) {
  const key = r.before.FullDPS > 0 ? 'FullDPS' : 'CombinedDPS';
  const cur = r.results.find((x) => x.name === now[0]);
  const base = cur ? cur.after : r.before;
  const pc = (a, b) => (a > 0 ? Math.round((b / a - 1) * 1000) / 10 : 0);
  const list = r.results.filter((x) => x !== cur).map((x) => ({
    name: x.name, stats: x.stats, recipe: x.recipe, dps: pc(base[key], x.after[key]), ehp: pc(base.TotalEHP, x.after.TotalEHP),
    mana: Math.round((x.after.Mana || 0) - (base.Mana || 0)), spirit: Math.round((x.after.Spirit || 0) - (base.Spirit || 0)),
  })).map((x) => ({ ...x, score: 0.6 * x.dps + 0.4 * x.ehp }))
    // an upgrade, or a trade that costs little of the other side
    .filter((x) => x.score >= 0.5 && x.dps >= -5 && x.ehp >= -15)
    .sort((a, b) => b.score - a.score);
  // the five best, and always the best damage one, so defence doesn't crowd it out
  const top = list.slice(0, 5), hit = [...list].sort((a, b) => b.dps - a.dps)[0];
  if (hit && hit.dps >= 1 && !top.includes(hit)) top[4] = hit;
  return { ok: true, now: now[0] || null, nowStats: cur ? cur.stats : null,
    // what the current one is worth on its own, which replacing it gives up
    nowWorth: cur ? { dps: pc(r.before[key], cur.after[key]), ehp: pc(r.before.TotalEHP, cur.after.TotalEHP) } : null, checked: r.checked, total: r.total, list: top };
}

module.exports = { rank, anointNames };
