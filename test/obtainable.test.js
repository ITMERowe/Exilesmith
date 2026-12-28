const assert = require('assert'), { obtainable } = require('../src/obtainable.js');
assert.strictEqual(obtainable('Ring 1', '#% to Fire Resistance', 12), 13);
assert.strictEqual(obtainable('Ring 1', '#% to Fire Resistance', 24), 18);
assert.ok(obtainable('Body Armour', '# to maximum Life', 80) > obtainable('Body Armour', '# to maximum Life', 16));
assert.strictEqual(obtainable('Ring 1', 'no such stat', 80), undefined);
for (const s of ['Helmet', 'Gloves', 'Boots', 'Amulet', 'Belt']) assert.ok(obtainable(s, '# to maximum Life', 38) > 0, s);
assert.ok(obtainable('Weapon 1', 'Adds # to # Cold Damage (Local)', 38) > 0);
{ // only what the base itself can roll, and no whole item of top tiers
  const { baseTags } = require('../src/obtainable.js'), dagger = baseTags(['Rarity: RARE', 'Honour Barb', 'Hexed Blade']), sword = baseTags(['Runeforged Bastard Sword']);
  assert.ok(dagger.has('one_hand_weapon') && sword.has('two_hand_weapon'));
  const fire = 'Adds # to # Fire Damage (Local)';
  assert.strictEqual(obtainable('Weapon 1', fire, 90, dagger), 69.25); // (47-59) to (74-97), not the (88-101) to (133-154) of level 81
  assert.ok(obtainable('Weapon 1', fire, 90, sword) > 90);
  assert.strictEqual(obtainable('Weapon 1', '#% increased Critical Hit Chance (Local)', 90, dagger), 41.5); // its best tier is only level 73
  const boots = baseTags(['Wrapped Sandals']), es = '# to maximum Energy Shield';
  assert.ok(obtainable('Boots', es, 90, boots) < obtainable('Body Armour', es, 90, new Set(['armour', 'body_armour', 'int_armour', 'default'])));
  assert.strictEqual(obtainable('Boots', '#% increased Armour and Energy Shield', 90, boots), null);
  assert.ok(baseTags(['Rarity: MAGIC', 'Glowing Hexed Blade of Ease']) === dagger);
}
console.log('obtainable ok');
