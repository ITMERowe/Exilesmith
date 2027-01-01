// The "Limited to: 1" augment check in src/find.js: which augments worn elsewhere go into the search's "not" group, and which listings get marked
'use strict';
const assert = require('assert');
const { find, limitedCheck, markLimited } = require('../src/find.js');
const xml = `<Items activeItemSet="1">
<Item id="10">Rarity: RARE\nBlade\nRune: Fenumus&apos; Rune of Agony\nImplicits: 0</Item>
<Item id="11">Rarity: RARE\nHelm\nRune: Amanamu&apos;s Gaze\nImplicits: 0</Item>
<ItemSet id="1"><Slot name="Weapon 1" itemId="0"/><Slot name="Weapon 2" itemId="10"/><Slot name="Helmet" itemId="11"/><Slot name="Gloves" itemId="0"/></ItemSet></Items>`;
const ids = (c) => c.not.flatMap((g) => g.filters.map((f) => f.id));
// a weapon takes the Agony rune from the other weapon; the helmet's group limit is armour-only here
const w = limitedCheck(xml, 'Weapon 1');
assert(ids(w).includes('rune.stat_3398787959'), 'Agony: chaos damage, searched as an augment stat');
assert(ids(w).every((id) => id.startsWith('rune.')), 'only augment stats, never explicit/implicit/crafted');
assert.strictEqual(w.not[0].type, 'not');
// the searched piece takes its own augments away: nothing excluded for the helmet except what Agony fits (a weapon only)
assert.deepStrictEqual(ids(limitedCheck(xml, 'Helmet')), []);
// gloves: the helmet's Ancient Augment limit applies to every Ancient Augment that fits gloves; the weapon-only Agony does not
const g = limitedCheck(xml, 'Gloves');
assert(g.not.length && !ids(g).includes('rune.stat_3398787959'));
assert(ids(g).every((id) => id.startsWith('rune.')));
assert.deepStrictEqual(limitedCheck(xml, 'Ring 1').not, [], 'no limited augment fits a ring');
assert.deepStrictEqual(limitedCheck('<Items activeItemSet="1"><ItemSet id="1"></ItemSet></Items>', 'Gloves').not, [], 'nothing worn, nothing excluded');
// a rune tattooed on the body (Runic Meridians) is worn too
const inked = xml.replace('<Items ', '<Tree activeSpec="1"><Spec nodes="39552"></Spec></Tree><Items ').replace('Rune: Fenumus&apos; Rune of Agony', 'Sockets: S').replace('</ItemSet>', '<RuneSlot runeName="Fenumus&apos; Rune of Agony" slotName="Gloves Rune #1"/></ItemSet>');
assert(ids(limitedCheck(inked, 'Weapon 1')).includes('rune.stat_3398787959'));
// marks: the same line at the same value; another value or another line is not marked
const marks = [{ name: 'Rune X', key: 'gain #% of damage as extra chaos damage', num: 13 }];
assert(/Rune X/.test(markLimited('Item Class: Bows\n+4 to Level (enchant)\nGain 13% of Damage as Extra Chaos Damage (rune)', marks)));
assert.strictEqual(markLimited('Gain 12% of Damage as Extra Chaos Damage (rune)', marks), '');
assert.strictEqual(markLimited('Gain 13% of Damage as Extra Chaos Damage', marks), '', 'only augment lines count');

// in a search: the "not" group is in every request, and is taken out (everywhere, from the start) when the site calls it too complex
const bodies = [];
global.fetch = async (url, o) => {
  const b = o && o.body ? JSON.parse(o.body) : null, json = (j, status = 200) => ({ status, ok: status === 200, headers: { get: () => null }, json: async () => j });
  if (/data\/stats/.test(url)) return json({ result: [{ id: 'explicit', entries: [{ id: 'explicit.stat_1', text: '+# to Strength' }] }] });
  bodies.push(b);
  if (global.refuse && JSON.stringify(b).includes('"not"')) return json({ error: { message: 'Query is too complex' } }, 400);
  return json({ id: 'Q', total: 30, result: [] });
};
const engine = { loadBuild: async () => ({ stats: {} }), makeQuery: async () => ({ query: { query: { filters: {}, stats: [] } }, modWeights: [{ id: 'explicit.stat_1', weight: 1, mean: 10 }] }), evalItems: async () => [] };
const hasNot = (b) => JSON.stringify(b).includes('"not"');
(async () => {
  const first = await find(engine, xml, 'Weapon 1', {});
  assert(first.ok && first.sent.search === bodies.length && first.sent.data === 1, 'the count of searches sent is what was sent');
  assert(bodies.length > 0 && bodies.every(hasNot) && JSON.stringify(bodies[0]).includes('rune.stat_3398787959'), 'every search carries the group');
  bodies.length = 0; global.refuse = true;
  assert((await find(engine, xml, 'Weapon 1', { price: 5 })).ok);
  assert(bodies.length > 1 && hasNot(bodies[0]) && !hasNot(bodies[bodies.length - 1]), 'refused with the group, asked again without it');
  assert(bodies.slice(2).every((b) => !hasNot(b)), 'once dropped, never again in that search');
  console.log('ok'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
