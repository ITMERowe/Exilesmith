'use strict';
const assert = require('assert'), http = require('http');
{ // the Squire's gear: what fits which slot, and reading text copied in game
  const { squireReason, squireLines } = require('../web/squire.js');
  assert.strictEqual(squireReason('Squire Weapon 1', 'TwoHandMace'), '');
  assert(squireReason('Squire Weapon 1', 'Bow') && squireReason('Squire Helmet', 'Boots'));
  assert.strictEqual(squireReason('Squire Body Armour', 'BodyArmour'), '');
  assert.strictEqual(squireLines('hello'), null);
  assert.deepStrictEqual(squireLines('Item Class: Helmets\nRarity: Rare\nDoom Crown\nIron Crown\n--------\nQuality: +20% (augmented)\nArmour: 50\n--------\nRequires: Level 10\n--------\nItem Level: 12\n--------\n+5 to Strength (rune)\n--------\n+30 to maximum Life'),
    ['Rarity: Rare', 'Doom Crown', 'Iron Crown', 'Quality: 20', 'Item Level: 12', 'Implicits: 1', '{rune}+5 to Strength', '+30 to maximum Life']);
}
{ // the Squire counts as an ally near you, unless the build says otherwise
  const { squireNear } = require('../src/find.js'), one = '<Input name="multiplierNearbyAlly" number="1"/>';
  const b = (config, on = 'true', set = 1) => `<PathOfBuilding2><Skills activeSkillSet="${set}"><SkillSet id="1"><Skill enabled="${on}"><Gem enabled="true" skillId="SquireCompanionPlayer"/></Skill></SkillSet><SkillSet id="2"></SkillSet></Skills>${config}</PathOfBuilding2>`;
  const two = (a, c) => `<Config activeConfigSet="2"><ConfigSet id="1">${a}</ConfigSet><ConfigSet id="2">${c}</ConfigSet></Config>`;
  assert.strictEqual(squireNear(b(two('', ''))), b(two('', one))); // the settings in use
  const own = b(two('', '<Input name="multiplierNearbyAlly" number="3"/>'));
  assert.strictEqual(squireNear(own), own);
  assert.strictEqual(squireNear(b('<Config activeConfigSet="1"><ConfigSet id="1"/></Config>')), b(`<Config activeConfigSet="1"><ConfigSet id="1">${one}</ConfigSet></Config>`));
  assert.strictEqual(squireNear(b('<Config/>')), b(`<Config>${one}</Config>`));
  assert.strictEqual(squireNear(b('')), b(`<Config>${one}</Config>`));
  for (const x of [b(two('', ''), 'false'), b(two('', ''), 'true', 2)]) assert.strictEqual(squireNear(x), x); // switched off, or in a skill set not in use
}
{ // a build gets the fight poe.ninja assumes, except what the player set and in poe.ninja's own exports
  const { asNinja } = require('../src/find.js'), b = (conf) => `<PathOfBuilding2><Config>${conf}</Config></PathOfBuilding2>`, on = [['multiplierRage', 30], ['conditionMoving', true]];
  const rage = '<Input name="multiplierRage" number="30"/>', moving = '<Input name="conditionMoving" boolean="true"/>', own = '<Input name="multiplierRage" number="0"/>', ninja = '<Input name="skill_number" number="1"/>';
  assert.strictEqual(asNinja(b(''), on), b(moving + rage));
  assert.strictEqual(asNinja(b(own), on), b(moving + own));
  assert.strictEqual(asNinja(b(ninja), on), b(ninja));
}
{ // a trade listing's text, for the popup on an upgrade's picture
  const { squireLines } = require('../web/squire.js');
  assert.deepStrictEqual(squireLines('Item Class: Amulet\nRarity: Rare\nEmpyrean Charm\nJade Amulet\n--------\nItem Level: 80\n--------\nGrants Skill: Level 11 Discipline (implicit)\n+12 to Dexterity (implicit)\n--------\n+30 to maximum Life\n--------\n+9% to Fire Resistance (desecrated)\n--------\nCorrupted'),
    ['Rarity: Rare', 'Empyrean Charm', 'Jade Amulet', 'Item Level: 80', 'Implicits: 2', 'Grants Skill: Level 11 Discipline', '+12 to Dexterity', '+30 to maximum Life', '{desecrated}+9% to Fire Resistance']);
}
const { waitFor, paced, sent, bare } = require('../src/find.js');

// rate limiter: headers are "max:period:penalty", state is "used:period:blocked"
const limits = (state) => new Headers({ 'x-rate-limit-rules': 'Ip', 'x-rate-limit-ip': '8:10:60', 'x-rate-limit-ip-state': state });
assert.strictEqual(waitFor(new Headers()), 0);
assert.strictEqual(waitFor(limits('6:10:0')), 0);
assert.strictEqual(waitFor(limits('7:10:0')), 10000); // one left in the window
assert.strictEqual(waitFor(limits('1:10:60')), 60000); // already blocked

assert.strictEqual(paced(1000), 0);
for (let i = 0; i < 15; i++) sent.push(1000 + i);
assert.strictEqual(paced(2000), 59000);
assert(paced(61000) <= 0);

// bare: only the worn amulet loses its anointment
const build = '<Items activeItemSet="1"><Item id="1">\nAmulet\nImplicits: 1\n{enchant}Allocates Heavy Buffer\n</Item><ItemSet id="1"><Slot name="Amulet" itemId="1"/></ItemSet></Items>';
assert(!bare(build).includes('Allocates') && bare(build).includes('Implicits: 0'));
assert.strictEqual(bare('<Items></Items>'), '<Items></Items>');

// Host/Origin check, against the server itself on loopback
process.env.PORT = process.env.PORT || '8851';
const port = +process.env.PORT, server = require('../src/serve.js');
const get = (headers) => new Promise((ok, no) => http.get({ host: '127.0.0.1', port, path: '/api/ping', headers, agent: false }, (r) => { r.resume(); ok(r.statusCode); }).on('error', no));
server.on('listening', async () => {
  try {
    const host = `127.0.0.1:${port}`;
    assert.strictEqual(await get({ host }), 200);
    assert.strictEqual(await get({ host: `localhost:${port}`, origin: `http://localhost:${port}` }), 200);
    assert.strictEqual(await get({ host: `evil.example:${port}` }), 403);
    assert.strictEqual(await get({ host, origin: 'http://evil.example' }), 403);
    assert.strictEqual(await get({ host, origin: 'null' }), 403);
    console.log('ok');
  } catch (e) { console.error(e); process.exitCode = 1; }
  server.close();
});

// the rating reads a saved item (entities and saved rolls included) and never exceeds three prefixes or suffixes
const { parts, variants } = require('../src/find.js');
const item = parts('<Item id="1">\nRarity: RARE\nName\nFalconer&apos;s Jacket\nImplicits: 1\n+20% to Fire Resistance\n+(5-9) to maximum Mana\nCorrupted\n<ModRange id="1" range="1"/>');
assert.deepStrictEqual(item, { unique: false, head: ['Rarity: RARE', 'Name', "Falconer's Jacket", 'Implicits: 1', '+20% to Fire Resistance'], own: ['{range:1}+(5-9) to maximum Mana'] });
const full = ['+9 to maximum Mana', '+9 to maximum Life', '50% increased Armour'];
assert(variants(full, ['+80 to maximum Life']).every((s) => s.length === 3 && s[1] === '+80 to maximum Life')); // the same stat is replaced, not doubled
assert(!variants(full, ['+90 to Evasion Rating']).some((s) => s.length === 4)); // no fourth prefix

// replacing an item takes the skill it gives with it: the group goes, and the main skill's number follows
{
  const { dropSkills, lessen } = require('../src/find.js');
  const g = (src, id) => `<Skill enabled="true"${src ? ` source="Item:${src}:X"` : ''}><Gem enabled="true" skillId="${id}"/></Skill>`;
  const b = (main) => `<PathOfBuilding2><Build mainSocketGroup="${main}"/><Items activeItemSet="1"><Item id="8">\nRarity: UNIQUE\nX\nImplicits: 2\nGrants Skill: Level 17 Arctic Cyclone\n+1 to Dexterity\n</Item><ItemSet id="1"><Slot itemId="8" name="Weapon 2"/></ItemSet></Items><Skills activeSkillSet="1"><SkillSet id="1">${g(4, 'A')}${g(8, 'B')}${g('', 'C')}</SkillSet></Skills></PathOfBuilding2>`;
  const d = dropSkills(b(3), 'Weapon 2');
  assert.deepStrictEqual([d.names, d.lostMain, d.unique], [['Arctic Cyclone'], false, true]);
  assert(/mainSocketGroup="2"/.test(d.xml) && /Implicits: 1\n\+1 to Dex/.test(d.xml) && !d.xml.includes('"B"') && d.xml.includes('"A"') && d.xml.includes('"C"'));
  assert.strictEqual(dropSkills(b(2), 'Weapon 2').lostMain, true);
  assert.strictEqual(dropSkills(b(1).replace(/Grants.*\n/, ''), 'Weapon 2'), null);
  const swap = (o) => ({ keep: 0.5, gone: (t) => (t === 'same' ? undefined : ['x']), ...o }), up4 = { score: 4, verdict: 'upgrade', breaks: [] };
  assert.deepStrictEqual(lessen(up4, swap(), ''), { ...up4, score: 2, verdict: 'small' });
  assert.strictEqual(lessen(up4, swap(), 'same'), up4);
  assert.strictEqual(lessen({ ...up4, verdict: 'risky', breaks: ['Life leech drops 100%'] }, swap({ lostMain: true }), '').verdict, 'tradeoff');
  assert.strictEqual(lessen({ ...up4, verdict: 'risky', breaks: ['Not enough Strength'] }, swap({ lostMain: true }), '').verdict, 'risky');
}

// a jewel is read from the socket in the tree in use
{
  const { slotText } = require('../src/find.js');
  const x = '<Tree activeSpec="2"><Spec><Sockets><Socket nodeId="5" itemId="1"/></Sockets></Spec><Spec><Sockets><Socket nodeId="5" itemId="2"/></Sockets></Spec></Tree><Item id="1">old</Item><Item id="2">new</Item>';
  require('assert')(slotText(x, 'Jewel 5').includes('new'));
  require('assert').strictEqual(slotText(x, 'Jewel 6'), '');
}
