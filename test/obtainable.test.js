const assert = require('assert'), { obtainable } = require('../src/obtainable.js');
assert.strictEqual(obtainable('Ring 1', '#% to Fire Resistance', 12), 13);
assert.strictEqual(obtainable('Ring 1', '#% to Fire Resistance', 24), 18);
assert.ok(obtainable('Body Armour', '# to maximum Life', 80) > obtainable('Body Armour', '# to maximum Life', 16));
assert.strictEqual(obtainable('Ring 1', 'no such stat', 80), undefined);
for (const s of ['Helmet', 'Gloves', 'Boots', 'Amulet', 'Belt']) assert.ok(obtainable(s, '# to maximum Life', 38) > 0, s);
assert.ok(obtainable('Weapon 1', 'Adds # to # Cold Damage (Local)', 38) > 0);
console.log('obtainable ok');
