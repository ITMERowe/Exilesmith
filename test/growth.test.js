'use strict';
// Passive routes, asked of the real engine: a low level tree is planned as a whole and reaches new ground within the
// points it will have; from level 75 on the advice stays near.
const assert = require('assert'), path = require('path'), { spawn } = require('child_process');
const engine = path.join(__dirname, '../engine'), cwd = path.join(engine, 'pob');
const build = (level) => `<PathOfBuilding2><Build level="${level}" characterLevelAutoMode="false" className="Sorceress" ascendClassName="None" mainSocketGroup="1" targetVersion="0_1"/>
<Skills activeSkillSet="1"><SkillSet id="1"><Skill enabled="true" mainActiveSkill="1"><Gem enabled="true" nameSpec="Fireball" skillId="FireballPlayer" gemId="Metadata/Items/Gem/SkillGemFireball" level="14" quality="0" count="1"/></Skill></SkillSet></Skills></PathOfBuilding2>`;
const ask = (level) => new Promise((ok, no) => {
  const p = spawn(path.join(engine, 'host', 'pobhost.exe'), ['../server.lua'], { cwd, windowsHide: true, env: { ...process.env, ENGINE_DIR: '..', HOST_DIR: '../host' } });
  let buf = ''; p.stdout.setEncoding('utf8'); p.on('error', no);
  p.stdout.on('data', (c) => { buf += c; const m = buf.match(/@@(.*)\r?\n/); if (m) { p.kill(); ok(JSON.parse(m[1])); } });
  p.stdin.write(JSON.stringify({ cmd: 'tree', xml: build(level), respec: false, set: 1 }) + '\n');
});
Promise.all([ask(20), ask(80)]).then(([low, high]) => {
  if (process.argv[2]) console.log(JSON.stringify([low, high], (k, v) => (k === 'changes' || k === 'add' ? undefined : v), 1));
  assert(low.ok, low.error); assert(high.ok, high.error);
  const route = low.list.filter((x) => !x.later), later = low.list.filter((x) => x.later);
  assert(route.length && route.some((x) => x.far), 'the route reaches new ground');
  assert.strictEqual(route.reduce((n, x) => n + x.points, 0), low.total);
  assert(low.total <= 30 && later.length <= 3);
  route.forEach((x, i) => { // every step stands on the ones before it, and no point is counted twice
    assert.strictEqual(new Set(x.add).size, x.add.length);
    assert.strictEqual(x.add.length, route.slice(0, i + 1).reduce((n, y) => n + y.points, 0));
    assert(x.level >= (i ? route[i - 1].level : 20) && x.level <= 100);
  });
  for (const x of later) assert(x.far && x.add.length === low.total + x.points);
  assert(high.list.length && high.list.every((x) => !x.later && x.points <= 7));
  console.log('growth ok');
}).catch((e) => { console.error(e); process.exit(1); });
