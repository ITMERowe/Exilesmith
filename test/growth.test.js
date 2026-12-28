'use strict';
// Passive routes, asked of the real engine: a low level tree is planned as a whole and reaches new ground within the
// points it will have; from level 75 on the advice stays near.
const assert = require('assert'), path = require('path'), { spawn } = require('child_process');
const engine = path.join(__dirname, '../engine'), cwd = path.join(engine, 'pob');
const build = (level, anoint) => `<PathOfBuilding2><Build level="${level}" characterLevelAutoMode="false" className="Sorceress" ascendClassName="None" mainSocketGroup="1" targetVersion="0_1"/>
<Skills activeSkillSet="1"><SkillSet id="1"><Skill enabled="true" mainActiveSkill="1"><Gem enabled="true" nameSpec="Fireball" skillId="FireballPlayer" gemId="Metadata/Items/Gem/SkillGemFireball" level="14" quality="0" count="1"/></Skill></SkillSet></Skills>${anoint ? `<Items activeItemSet="1"><Item id="1">
Rarity: RARE
Test Charm
Crimson Amulet
Implicits: 1
{enchant}Allocates ${anoint}
</Item><ItemSet id="1"><Slot name="Amulet" itemId="1"/></ItemSet></Items>` : ''}</PathOfBuilding2>`;
const ask = (level, anoint) => new Promise((ok, no) => {
  const p = spawn(path.join(engine, 'host', 'pobhost.exe'), ['../server.lua'], { cwd, windowsHide: true, env: { ...process.env, ENGINE_DIR: '..', HOST_DIR: '../host' } });
  let buf = ''; p.stdout.setEncoding('utf8'); p.on('error', no);
  p.stdout.on('data', (c) => { buf += c; const m = buf.match(/@@(.*)\r?\n/); if (m) { p.kill(); ok(JSON.parse(m[1])); } });
  p.stdin.write(JSON.stringify({ cmd: 'tree', xml: build(level, anoint), respec: false, set: 1 }) + '\n');
});
Promise.all([ask(20), ask(80), ask(20)]).then(async ([low, high, twin]) => {
  if (process.argv[2]) console.log(JSON.stringify([low, high], (k, v) => (k === 'changes' || k === 'add' ? undefined : v), 1));
  assert(low.ok, low.error); assert(high.ok, high.error);
  assert.deepStrictEqual(twin.list.map((x) => x.name), low.list.map((x) => x.name), 'the same question gets the same plan');
  const route = low.list.filter((x) => !x.later), later = low.list.filter((x) => x.later);
  assert(route.length && route.some((x) => x.far), 'the route reaches new ground');
  assert.strictEqual(route.reduce((n, x) => n + x.points, 0), low.total);
  assert(low.total <= 30 && later.length <= 3);
  route.forEach((x, i) => { // every step stands on the ones before it, and no point is counted twice
    assert.strictEqual(new Set(x.add).size, x.add.length);
    assert.strictEqual(x.add.length, route.slice(0, i + 1).reduce((n, y) => n + y.points, 0));
    assert(x.level >= (i ? route[i - 1].level : 20) && x.level <= 100);
  });
  // a fire skill's tree is not led away by passives that only help cold, lightning, bleeding or poison
  const other = /\b(cold|chill|freez|frozen|lightning|shock|electrocut|bleed|chaos|poison)/i, own = /\b(fire|burn|ignit|flammab|elemental)/i;
  for (const x of [...low.list, ...high.list]) assert(!x.stats.filter((l) => !/as extra|taken|resistance/i.test(l)).some((l) => other.test(l)) || x.stats.some((l) => own.test(l)), `${x.name} is not for this skill`);
  for (const x of later) assert(x.far && x.add.length === low.total + x.points);
  assert(high.list.length && high.list.every((x) => !x.later && x.points <= 7));
  // a notable the amulet already gives is no goal, near or far
  await Promise.all([[20, low], [80, high]].map(async ([level, r]) => {
    const name = r.list[0].name, again = await ask(level, name);
    assert(again.ok && again.list.length && again.list.every((x) => x.name !== name), `${name} is anointed already`);
  }));
  console.log('growth ok');
}).catch((e) => { console.error(e); process.exit(1); });
