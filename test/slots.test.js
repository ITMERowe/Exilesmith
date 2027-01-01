'use strict';
// Gear that takes away or gives back another slot, jewels that hold up passives, sockets with rules, and what an item forbids.
const assert = require('assert'), path = require('path');
const F = require('../src/find.js'), runes = require('../src/runes.js'), { anointNames, anointRoom } = require('../src/anoint.js');
const { createEngine } = require('../upgrade-checker/src/pobengine.js');

const item = (id, rarity, name, base, lines) => `<Item id="${id}">\nRarity: ${rarity}\n${name}\n${base}\nImplicits: 0\n${lines}\n</Item>`;
const gem = (name, id) => `<Gem enabled="true" nameSpec="${name}" skillId="${id}" level="14" quality="0" count="1"/>`;
const doc = (items, slots, { nodes = '', sockets = '' } = {}) => `<PathOfBuilding2><Build level="70" className="Warrior" ascendClassName="None" mainSocketGroup="1" targetVersion="0_1"/><Tree activeSpec="1"><Spec classId="6" ascendClassId="0" nodes="${nodes}"><Sockets>${sockets}</Sockets></Spec></Tree>
<Skills activeSkillSet="1"><SkillSet id="1"><Skill enabled="true" mainActiveSkill="1">${gem('Boneshatter', 'BoneshatterPlayer')}</Skill><Skill enabled="true" source="Item:2:Test Shell">${gem('Impurity', 'ImpurityPlayer')}</Skill></SkillSet></Skills>
<Items activeItemSet="1">${items.join('')}<ItemSet id="1">${Object.entries(slots).map(([s, id]) => `<Slot name="${s}" itemId="${id}"/>`).join('')}</ItemSet></Items><Config activeConfigSet="1"><ConfigSet id="1"/></Config></PathOfBuilding2>`;
const rain = "Can&apos;t use Body Armour\nYou can wield Two-Handed Axes, Maces and Swords in one hand", bare = 'Rarity: RARE\nTest Cap\nDecorated Helm\nImplicits: 0\n+50 to maximum Life';
const body = item(2, 'RARE', 'Test Shell', 'Leather Vest', 'Grants Skill: Level 9 Impurity\n+100 to maximum Life');
const mace = (id) => item(id, 'RARE', 'Test Maul ' + id, 'Oak Greathammer', '100% increased Physical Damage');

{ // which slot is blocked, and what comes off with or for an item
  const blocked = doc([item(1, 'UNIQUE', 'The Bringer of Rain', 'Decorated Helm', rain), body], { Helmet: 1, 'Body Armour': 2 });
  assert.deepStrictEqual(F.blockedBy(blocked), { 'Body Armour': 'The Bringer of Rain' });
  const off = F.unblocked(blocked);
  assert(!F.slotText(off, 'Body Armour') && F.slotText(off, 'Helmet') && !off.includes('Impurity" skillId'), 'the blocked item and its skill are out');
  const plain = doc([body], { 'Body Armour': 2 });
  assert.strictEqual(F.unblocked(plain), plain);
  assert.deepStrictEqual(F.takesOff(plain, 'Helmet')("Can't use Body Armour"), ['Body Armour']);
  assert.deepStrictEqual(F.takesOff(plain, 'Helmet')(bare), []);
  const ring = item(3, 'UNIQUE', "Thief&apos;s Torment", 'Prismatic Ring', "Can&apos;t use other Rings");
  assert.deepStrictEqual(F.blockedBy(doc([ring, item(4, 'RARE', 'B', 'Ruby Ring', '')], { 'Ring 1': 4, 'Ring 2': 3 })), { 'Ring 1': "Thief's Torment" });
  assert.deepStrictEqual(F.blockedBy(doc([ring], { 'Ring 1': 3, 'Ring 2': 3 })), { 'Ring 2': "Thief's Torment" }, 'two that block each other leave one');
  const two = { Gloves: 5, 'Weapon 1': 6, 'Weapon 2': 7 }, gear = [item(5, 'RARE', 'G', 'Stocky Mitts', 'Giant&apos;s Blood'), mace(6), mace(7)];
  assert.deepStrictEqual(F.takesOff(doc(gear, two), 'Gloves')(bare), ['Weapon 2']);
  assert.deepStrictEqual(F.takesOff(doc(gear, two), 'Gloves')("Giant's Blood"), []);
  assert.deepStrictEqual(F.takesOff(doc(gear, two, { nodes: '5,32349' }), 'Gloves')(bare), [], 'the tree has it too');
  assert.deepStrictEqual(F.takesOff(doc(gear, { Gloves: 5, 'Weapon 1': 6 }), 'Gloves')(bare), []);
  const jewel = doc([item(8, 'UNIQUE', 'From Nothing', 'Diamond', 'Passives in Radius of X can be Allocated\nwithout being connected to your tree')], {}, { sockets: '<Socket nodeId="77" itemId="8"/>' });
  assert.deepStrictEqual([F.takesOff(jewel, 'Jewel 77')(bare), F.slotText(F.emptied(jewel, ['Jewel 77']).xml, 'Jewel 77')], [['Jewel 77'], '']);
  // another class's starting point: kept only by a jewel for the same class
  const split = (c) => `Can Allocate Passive Skills from the ${c}'s starting point`, two2 = doc([item(8, 'UNIQUE', 'Split Personality', 'Ruby', split('Ranger').replace("'", '&apos;'))], {}, { sockets: '<Socket nodeId="77" itemId="8"/>' });
  assert.deepStrictEqual([bare, split('Ranger'), split('Shadow')].map((t) => F.takesOff(two2, 'Jewel 77')(t).length), [1, 0, 1]);
}
{ // a jewel can hold up two two-handers too, and keystones that come or go are named
  const jewel = item(8, 'UNIQUE', 'Flesh Crucible', 'Diamond', 'Giant&apos;s Blood'), two = [mace(6), mace(7), jewel], at = { sockets: '<Socket nodeId="77" itemId="8"/>', nodes: '77' }, xml = doc(two, { 'Weapon 1': 6, 'Weapon 2': 7 }, at);
  assert.deepStrictEqual([F.takesOff(xml, 'Jewel 77')(bare), F.keystones(xml, 'Jewel 77')(bare), F.bigHands(xml) !== xml], [['Weapon 2'], ["Loses Giant's Blood"], true]);
  assert.deepStrictEqual(F.keystones(xml, 'Helmet')("Giant's Blood\nBlood Magic (rune)"), ['Gains Blood Magic']);
  assert.deepStrictEqual(F.keystones(doc(two, {}, { ...at, nodes: '77,32349' }), 'Jewel 77')(bare), [], 'the tree has it');
  // the same jewel in a second tree: it counts only while that tree is the one in use (trees have no id, only their place)
  const other = xml.replace(/(<Tree\b[^<>]*>)/, '$1<Spec nodes="1"><Sockets/></Spec>'), second = other.replace(/activeSpec="\d+"/, 'activeSpec="2"');
  assert.deepStrictEqual([F.bigHands(other) !== other, F.bigHands(second) !== second], [false, true]);
}
{ // passives that change a slot: a third ring, a Normal body armour only, runes tattooed on the body
  const ring = item(3, 'UNIQUE', "Thief&apos;s Torment", 'Prismatic Ring', "Can&apos;t use other Rings");
  assert.deepStrictEqual(Object.keys(F.blockedBy(doc([ring], { 'Ring 1': 3 }, { nodes: '5,34785,9' }))), ['Ring 2', 'Ring 3']);
  assert.deepStrictEqual([F.thirdRing(doc([], {}, { nodes: '34785' })), F.thirdRing(doc([], {}, { nodes: '134785,347850' })), F.normalOnly(doc([], {}, { nodes: '1,9988' }))], [true, false, true]);
  const inked = runes.tattooed(doc([body], { 'Body Armour': 2 }, { nodes: '39552' }), 'Helmet Rune #1', "Farrul's Rune of the Hunt");
  assert.deepStrictEqual(runes.tattoos(inked).map((t) => t.rune), ["Farrul's Rune of the Hunt", 'None', 'None', 'None', 'None']);
  assert.deepStrictEqual([runes.wornElse(inked, 'Body Armour').includes("Farrul's Rune of the Hunt"), runes.wornElse(inked, 'Helmet Rune #1').includes("Farrul's Rune of the Hunt")], [true, false]);
  assert.strictEqual(runes.tattoos(runes.tattooed(inked, 'Helmet Rune #1', 'Body Rune'))[0].rune, 'Body Rune');
  assert.deepStrictEqual(runes.tattoos(doc([body], { 'Body Armour': 2 })), []);
}
{ // only the chosen variant's lines, and the sockets' own rules
  const text = 'Selected Variant: 2\n{variant:1}This item gains bonuses from Socketed Items as though it was a Helmet\n{variant:2}This item gains bonuses from Socketed Items as though it was a Body Armour\nOnly Runes can be Socketed in this item';
  const r = runes.socketRules('Helmet', text);
  assert.deepStrictEqual([r.as, r.only, r.own, runes.socketRules('Helmet', bare).own], ['body armour', 'Rune', true, false]);
  assert(runes.candidates('Helmet', 100, r).every((n) => runes.AUG[n].type === 'Rune' && runes.AUG[n].kinds.some((k) => k === 'armour' || k === 'body armour')));
  assert(runes.candidates('Body Armour', 100, { only: 'SoulCore', also: ['gloves'] }).every((n) => runes.AUG[n].type === 'SoulCore'));
}
{ // an amulet that holds several anointments gives one away
  const amulet = (n) => doc([item(1, 'UNIQUE', 'Strugglescream', 'Amber Amulet', ['A', 'B', 'C', 'D'].slice(0, n).map((x) => `{enchant}Allocates ${x}`).join('\n') + '\nCan have 3 additional Instilled Modifiers').replace('Implicits: 0', 'Implicits: ' + n)], { Amulet: 1 });
  assert.deepStrictEqual([anointNames(F.bare(amulet(4))), anointRoom(amulet(4)), anointRoom(amulet(2))], [['B', 'C', 'D'], 0, 2]);
  assert(/Implicits: 3/.test(F.bare(amulet(4))));
}
{ // a charm that no longer fits is named, one that was never worn is not
  const st = (o) => ({ CombinedDPS: 100, TotalEHP: 100, Life: 100, ...o });
  assert(F.judge(st({ CharmLimit: 3, Charms: 3 }), st({ CharmLimit: 1 }), {}).breaks.some((b) => b === 'Charm slots 3 → 1: 2 charms come off'));
  assert(!F.judge(st({ CharmLimit: 3, Charms: 1 }), st({ CharmLimit: 1 }), {}).breaks.length);
}
{ // capped only while a banner is planted: said when an item causes it, not when it was so before, and not without a banner
  const st = (total) => ({ CombinedDPS: 100, TotalEHP: 100, Life: 100, FireResist: 79, FireResistTotal: total, FireResistMax: 79 });
  const banner = { names: ['Dread Banner'], res: { Fire: { total: 25, max: 4, left: 75 } } }, says = (a, b, o) => F.judge(st(a), st(b), o).breaks;
  assert.deepStrictEqual(says(101, 95, { banner }), ["Fire resistance is 70% until you plant Dread Banner"]);
  assert.deepStrictEqual([says(101, 100, { banner }), says(95, 95, { banner }), says(101, 95, {})], [[], [], []]);
}

(async () => {
  const engine = createEngine({ log: () => {}, appPath: path.join(__dirname, '../upgrade-checker'), packaged: false });
  try {
    // two two-handers held through the helmet: another helmet costs the off-hand, and the answer is the build without it
    const xml = F.bigHands(doc([item(1, 'UNIQUE', 'Test Rain', 'Decorated Helm', rain.split('\n')[1]), mace(6), mace(7)], { Helmet: 1, 'Weapon 1': 6, 'Weapon 2': 7 }));
    await engine.loadBuild(xml);
    const swap = await F.swapper(engine, xml, 'Helmet', null), [r] = await swap.run([{ slot: 'Helmet', text: bare }]);
    await engine.loadBuild(F.emptied(xml, ['Weapon 2']).xml);
    const [real] = await engine.evalItems([{ slot: 'Helmet', text: bare }]);
    assert(r.ok && real.ok && r.after.CombinedDPS === real.after.CombinedDPS && r.before.CombinedDPS !== real.before.CombinedDPS, 'judged without the off-hand, against the build with it');
    assert.deepStrictEqual(r.gone, ['Your off-hand weapon comes off']);
    // a tattooed rune is tried by name, and a base called Exceptional is read as the base it is
    const [ink, bad, exc] = await engine.evalItems([{ slot: 'Body Armour Rune #1', text: 'Body Rune' }, { slot: 'Body Armour Rune #1', text: 'No Such Rune' }, { slot: 'Body Armour', text: 'Rarity: RARE\nTest\nExceptional Ornate Plate\nImplicits: 0\n+50 to maximum Life' }]);
    assert.deepStrictEqual([ink.ok, bad.ok, exc.ok], [true, false, true]);
    // a line Path of Building cannot read is named, and so is a skill the item forbids
    const war = doc([], {}).replace('</SkillSet>', `<Skill enabled="true">${gem('Infernal Cry', 'InfernalCryPlayer')}</Skill></SkillSet>`);
    await engine.loadBuild(war);
    const [w] = await engine.evalItems([{ slot: 'Helmet', text: 'Rarity: UNIQUE\nTest Roar\nDecorated Helm\nImplicits: 0\n50% chance to Avoid Death from Hits\n+50 to maximum Life\nCannot use Warcries' }]);
    assert.deepStrictEqual([w.stops, w.unread], [['Infernal Cry'], ['50% chance to Avoid Death from Hits']]);
    assert.deepStrictEqual(F.notCounted(['50% chance to Avoid Death from Hits', "Can't use Body Armour", 'Int: 90']), ['50% chance to Avoid Death from Hits']);
  } finally { await engine.stop(); }
  console.log('slots ok');
})().catch((e) => { console.error(e); process.exit(1); });
