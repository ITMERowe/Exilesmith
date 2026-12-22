// Matches shown as they are read: what find() hands to `progress` batch by batch, put together and sorted, is the final list
'use strict';
const assert = require('assert');
const { find } = require('../src/find.js');
const ids = Array.from({ length: 25 }, (_, i) => 'id' + i);
const fetches = [];
global.fetch = async (url, o) => {
  const json = (j) => ({ status: 200, ok: true, headers: { get: () => null }, json: async () => j });
  if (/data\/stats/.test(url)) return json({ result: [{ id: 'explicit', entries: [{ id: 'explicit.stat_1', text: '+# to Strength' }] }] });
  if (/\/fetch\//.test(url)) {
    const got = url.split('/fetch/')[1].split('?')[0].split(',');
    fetches.push(got.length);
    return json({ result: got.map((id) => ({ id, listing: { price: { amount: 1, currency: 'exalted' }, account: { name: 's' } }, item: { name: 'Item ' + id, baseType: 'Bow', typeLine: 'Bow', rarity: 'Rare', ilvl: 80, identified: true, explicitMods: ['+10 to Strength'] } })) });
  }
  return json({ id: 'Q', total: 30, result: ids });
};
let n = 0;
const engine = { loadBuild: async () => ({ stats: {} }), makeQuery: async () => ({ query: { query: { filters: {}, stats: [] } }, modWeights: [{ id: 'explicit.stat_1', weight: 1, mean: 10 }] }),
  evalItems: async (list) => list.map(() => ({ ok: true, before: { AverageDamage: 1000, TotalEHP: 5000 }, after: { AverageDamage: 1000 + 40 * ++n, TotalEHP: 5000 } })) };
const xml = '<Items activeItemSet="1"><ItemSet id="1"><Slot name="Weapon 1" itemId="0"/></ItemSet></Items>';
(async () => {
  const batches = [];
  const streamed = await find(engine, xml, 'Weapon 1', { quick: true, progress: (fresh) => batches.push(fresh) });
  assert(streamed.ok && batches.length > 1, 'more than one batch arrived before the end');
  assert(batches.every((b) => b.length > 0 && b.length <= 10), 'a batch is at most one fetch of ten');
  const all = batches.flat().sort((a, b) => a.breaks.length - b.breaks.length || b.score - a.score);
  assert.strictEqual(all.length, streamed.results.length, 'every result was shown as it was found');
  assert.deepStrictEqual(all.map((x) => x.text), streamed.results.map((x) => x.text), 'same list, same order');
  n = 0;
  const plain = await find(engine, xml, 'Weapon 1', { quick: true });
  assert.strictEqual(plain.results.length, streamed.results.length, 'without a listener nothing changes');
  console.log('ok'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
