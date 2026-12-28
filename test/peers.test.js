// What top builds take must steer the suggestions: gear stats, uniques and anointments. Run: node test/peers.test.js
const assert = require('assert'), fs = require('fs'), path = require('path');
const { habit, likeUniques } = require('../src/find.js');
const { rank } = require('../src/anoint.js');

// a stat most of their rares carry moves ahead of one none of them does
const key = [['a', '#% increased Thorns damage'], ['b', '#% increased Stun Buildup'], ['c', '# to maximum Life']].map(([id, text]) => ({ id, text, min: 1 }));
const like = { n: 8, rares: { Boots: 4, Ring: 2 }, stats: { Boots: { '# to maximum life': 4 } }, wear: { Belt: { Mageblood: 7, Headhunter: 1 }, Helmet: { 'Constricting Command': 5 } } };
assert.deepStrictEqual(habit(key, 'Boots', like).map((k) => k.id), ['a', 'b', 'c'], 'one place up at most ties');
like.stats.Boots['#% increased stun buildup'] = 4;
assert.deepStrictEqual(habit(key, 'Boots', like).map((k) => k.id), ['b', 'a', 'c']);
assert.strictEqual(habit(key, 'Ring 1', like), key, 'two rares are too few to learn from');
assert.strictEqual(habit(key, 'Boots', null), key, 'no data: unchanged');
// the others all wear Spirit there: looked up for a build that has some (no stat list is loaded here, so it throws), not for one that has none
const spirit = { rares: { Boots: 4 }, stats: { Boots: { '# to spirit': 4 } } };
assert.throws(() => habit(key, 'Boots', spirit)); assert.strictEqual(habit(key, 'Boots', spirit, 0).length, key.length);

// a unique counts when two or more wear it and you do not
assert.deepStrictEqual(likeUniques('Belt', like, ''), [['Mageblood', 7]]);
assert.deepStrictEqual(likeUniques('Belt', like, 'Rarity: UNIQUE\nMageblood\n'), []);

// anointments: close calls go to what they take
const at = (dps) => ({ CombinedDPS: dps, TotalEHP: 1000, Life: 1000 });
const r = rank({ before: at(100), results: [{ name: 'Rare pick', after: at(111) }, { name: 'Their pick', after: at(110), habit: 0.8 }] }, []);
assert.strictEqual(r.list[0].name, 'Their pick');

// the data ships without player names
const data = fs.readFileSync(path.join(__dirname, '../engine/peers.lua'), 'utf8');
assert.ok((data.match(/skill=/g) || []).length >= 100 && !/account|character/i.test(data.replace(/"[^"]*"/g, '')));
console.log('peers ok');
