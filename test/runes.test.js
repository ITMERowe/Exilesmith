'use strict';
// Augment advice (src/runes.js): what is offered, that a rewritten item is the same item, and that picks hold as a set.
const assert = require('assert'), path = require('path');
const runes = require('../src/runes.js'), { slotText, parts, judge } = require('../src/find.js');
const { createEngine } = require('../upgrade-checker/src/pobengine.js');

{ // only what the level can use, the best tier of each, and never one bound to its socket
  const low = runes.candidates('Helmet', 20), high = runes.candidates('Weapon 1', 60);
  assert(low.length && low.every((n) => runes.AUG[n].req <= 20 && !runes.AUG[n].bound));
  assert(high.includes("Farrul's Rune of the Hunt") && high.includes('Perfect Iron Rune') && !high.includes('Greater Iron Rune') && !high.includes('Iron Rune'));
  assert(!runes.candidates('Helmet', 100).includes('Raven-Touched Shard') && runes.AUG['Raven-Touched Shard'].bound);
  assert(runes.stays('Boar Idol') && runes.stays('Raven-Touched Shard') && !runes.stays('Greater Iron Rune') && !runes.stays('None') && runes.stays('No Such Augment')); // the one that feeds Rage is not swapped out
}

{ // one limit for the whole group, and nothing Path of Building measures wrong
  // from 20% penetration no more of it is offered
  const topotante = (pen) => runes.candidates('Weapon 1', 100, {}, pen).includes('Soul Core of Topotante');
  assert(topotante() && topotante({ Elemental: 19 }) && !topotante({ Elemental: 20 }) && !runes.overpens('#% increased Cold Damage', { Cold: 99 }));
  const { AUG } = runes, names = runes.candidates('Boots', 100);
  assert(AUG["Tecrod's Gaze"].limit && AUG["Tecrod's Gaze"].limit === AUG["Amanamu's Gaze"].limit && AUG["Farrul's Rune of the Hunt"].limit === "Farrul's Rune of the Hunt");
  assert(!names.includes("Amanamu's Gaze") && names.includes("Tecrod's Gaze") && !names.includes('Perfect Ward Rune') && runes.candidates('Body Armour', 100).includes("Amanamu's Gaze"));
}

{ // what a saved build and a listing turn into before anything is measured
  const { withGrants, bare, bigHands, dropSkills } = require('../src/find.js');
  const text = 'Item Class: Weapon 1\nRarity: Rare\nX\n--------\nItem Level: 80\n--------\n+5 to Strength', raw = { item: { grantedSkills: [{ name: 'Grants Skill', values: [['Level 18 [FleshChunks|Flesh Chunks]', 25]] }] } };
  const got = withGrants({ listingText: text }, raw).listingText;
  assert(got.includes('Item Level: 80\n--------\nGrants Skill: Level 18 Flesh Chunks\n--------\n') && withGrants({ listingText: got }, raw).listingText === got && withGrants({ listingText: text }, {}).listingText === text);
  const wear = (slot, lines) => `<PathOfBuilding2><Build level="60" mainSocketGroup="1"/><Skills activeSkillSet="1"><SkillSet id="1"></SkillSet></Skills><Items activeItemSet="1"><Item id="1">\nRarity: RARE\nX\nY\n${lines}\n</Item><ItemSet id="1"><Slot name="${slot}" itemId="1"/></ItemSet></Items><Config activeConfigSet="1"><ConfigSet id="1"/></Config></PathOfBuilding2>`;
  const plain = bare(wear('Amulet', 'Implicits: 1\n{enchant}Allocates Devastation\n{range:0.5}+(1-3) to Strength\n<ModRange id="2" range="0.5"/>'));
  assert(/Implicits: 0/.test(plain) && !/ModRange|Allocates/.test(plain) && /\{range:0.5\}/.test(plain));
  const big = wear('Gloves', "Implicits: 0\nGiant&apos;s Blood"), none = wear('Gloves', 'Implicits: 0\n+5 to Strength');
  assert(/<ConfigSet id="1"><CustomModifierBlock[^>]*>You can wield Two-Handed/.test(bigHands(big)) && bigHands(none) === none);
  assert.deepStrictEqual(dropSkills(wear('Amulet', 'Implicits: 2\nGrants Skill: Level 5 Impurity\nGrants Skill: Level 9 Impurity'), 'Amulet').names, ['Impurity']);
}

const gem = (name, id) => `<Gem enabled="true" nameSpec="${name}" skillId="${id}" level="14" quality="0" count="1"/>`;
const xml = `<PathOfBuilding2><Build level="60" className="Ranger" ascendClassName="None" mainSocketGroup="1" targetVersion="0_1"/>
<Skills activeSkillSet="1"><SkillSet id="1"><Skill enabled="true" mainActiveSkill="1">${gem('Viper Strike', 'ViperStrikePlayer')}</Skill></SkillSet></Skills>
<Items activeItemSet="1"><Item id="1">
Rarity: RARE
Test Fang
Glass Shank
Sockets: S S
Rune: Lesser Iron Rune
Rune: None
Implicits: 2
{enchant}{rune}14% increased Physical Damage
{enchant}{rune}Bonded: 20% increased effect of Fully Broken Armour
{range:0.2}Adds (5-9) to (10-14) Physical Damage
{range:0.9}(10-20)% increased Attack Speed
<ModRange id="3" range="0.2"/><ModRange id="4" range="0.9"/>
</Item><Item id="2">
Rarity: RARE
Test Shell
Leather Vest
Sockets: S
Rune: None
Implicits: 0
{range:0.5}+(20-40) to maximum Life
<ModRange id="1" range="0.5"/>
</Item><ItemSet id="1"><Slot name="Weapon 1" itemId="1"/><Slot name="Body Armour" itemId="2"/></ItemSet></Items>
<Config activeConfigSet="1"><ConfigSet id="1"/></Config></PathOfBuilding2>`;

(async () => {
  const engine = createEngine({ log: () => {}, appPath: path.join(__dirname, '../upgrade-checker'), packaged: false });
  try {
    const before = (await engine.loadBuild(xml)).stats;
    assert(before.CombinedDPS > 0, 'the test build does damage');
    // an item written back with the augments it has is the same build: no roll moves to another line (Path of Building
    // numbers the saved rolls by line, augment lines included, so a second augment line would shift them all)
    const saved = slotText(xml, 'Weapon 1'), item = parts(saved), same = (await engine.loadBuild(runes.inBuild(xml, saved, item, ['Lesser Iron Rune', 'None']))).stats;
    for (const k of Object.keys(before)) if (typeof before[k] === 'number') assert(Math.abs(before[k] - same[k]) < 1e-6, k + ' moved when the item was only rewritten');
    const r = await runes.advice(engine, xml);
    if (process.argv[2]) console.log(JSON.stringify(r, null, 1));
    const weapon = r.picks.find((p) => p.slot === 'Weapon 1');
    assert(r.ok && weapon && weapon.in.length === 2 && weapon.dps > 0, 'both sockets of the weapon get something better');
    const names = r.picks.flatMap((p) => p.in);
    assert(names.every((a) => a.level <= 60 && a.gives.length), 'nothing above the level, each with what it gives');
    const limited = names.filter((a) => a.limited).map((a) => a.name);
    assert.strictEqual(new Set(limited).size, limited.length, 'a Limited augment is advised once');
    // the total is the build with every pick written in, loaded again
    let cur = xml;
    for (const p of r.picks) { const s = slotText(cur, p.slot), it = parts(s), now = it.head.filter((l) => /^Rune: /.test(l)).map((l) => l.slice(6)), set = now.slice(); for (const a of p.in) set[set.findIndex((n, i) => p.out.some((o) => o.name === n) && now[i] === n)] = a.name, now[now.findIndex((n) => p.out.some((o) => o.name === n))] = '-'; cur = runes.inBuild(cur, s, it, set); }
    const after = (await engine.loadBuild(cur)).stats;
    assert(Math.abs((after.CombinedDPS / before.CombinedDPS - 1) * 100 - r.total.dps) < 0.11, `total ${r.total.dps}% is what the changed build gives (${((after.CombinedDPS / before.CombinedDPS - 1) * 100).toFixed(2)}%)`);
    // a listing keeps its own numbers; better runes are an extra, and only when rewriting it changes nothing
    await engine.loadBuild(xml);
    const listing = 'Item Class: Daggers\nRarity: Rare\nSeller Fang\nGlass Shank\n--------\nItem Level: 60\n--------\n14% increased Physical Damage (rune)\n--------\nAdds 7 to 12 Physical Damage';
    const now = runes.held({ sockets: [{}], socketedItems: [{ typeLine: 'Flesh Chunks' }, { typeLine: 'Lesser Iron Rune', socket: 0 }] }), run = (x) => engine.evalItems(x);
    assert.deepStrictEqual(now, ['Lesser Iron Rune']);
    const [{ after: sold }] = await run([{ slot: 'Weapon 1', text: listing }]), extra = runes.listingRunes(run, xml, 'Weapon 1', (x, y) => judge(x, y, {}));
    const got = await extra(listing, now, sold);
    assert(got && got.out[0] === 'Lesser Iron Rune' && got.in.length === 1 && got.dps.pct > 0);
    assert.strictEqual(await extra(listing, ['None'], sold), undefined, 'numbers that do not match give no advice');
    assert.strictEqual(await extra(listing, ['Some New Rune'], sold), undefined);
    console.log('runes ok');
  } finally { await engine.stop(); }
})().catch((e) => { console.error(e); process.exit(1); });
