'use strict';
// Supports for Spirit skills, asked of the real engine: a caster who runs out of mana gets Clarity, one who does not is
// not offered it, and nothing is offered that needs more Spirit than there is.
const assert = require('assert'), path = require('path'), { spawn } = require('child_process');
const engine = path.join(__dirname, '../engine'), cwd = path.join(engine, 'pob');
const build = (mods) => `<PathOfBuilding2><Build level="60" className="Sorceress" ascendClassName="None" mainSocketGroup="1" targetVersion="0_1"/>
<Skills activeSkillSet="1"><SkillSet id="1">
<Skill enabled="true" mainActiveSkill="1"><Gem enabled="true" nameSpec="Fireball" skillId="FireballPlayer" gemId="Metadata/Items/Gem/SkillGemFireball" level="14" quality="0" count="1"/></Skill>
<Skill enabled="true" mainActiveSkill="1"><Gem enabled="true" nameSpec="Convalescence" skillId="ConvalescencePlayer" gemId="Metadata/Items/Gems/SkillGemConvalescence" level="10" quality="0" count="1"/></Skill>
</SkillSet></Skills><Config activeConfigSet="1"><ConfigSet id="1"><Input name="customMods" string="${mods}"/></ConfigSet></Config></PathOfBuilding2>`;
const p = spawn(path.join(engine, 'host', 'pobhost.exe'), ['../server.lua'], { cwd, windowsHide: true, env: { ...process.env, ENGINE_DIR: '..', HOST_DIR: '../host' } });
let buf = '', next; p.stdout.setEncoding('utf8');
p.stdout.on('data', (c) => { buf += c; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (l.startsWith('@@')) next(JSON.parse(l.slice(2))); } });
const ask = (mods) => new Promise((ok) => { next = ok; p.stdin.write(JSON.stringify({ cmd: 'spirit', xml: build(mods), set: 1 }) + '\n'); });
(async () => {
  const adds = (r) => { assert(r.ok, r.error); assert.strictEqual(r.skills.length, 1); return Array.isArray(r.skills[0].adds) ? r.skills[0].adds : []; };
  const thirsty = await ask('+200 to Spirit'), sated = await ask('+200 to Spirit\nRegenerate 5000 Mana per second'), full = await ask('+1 to Spirit');
  if (process.argv[2]) console.log(JSON.stringify([thirsty, sated, full], null, 1));
  assert(thirsty.short.mana.cost > thirsty.short.mana.back);
  assert(/^Clarity/.test(adds(thirsty)[0].name) && adds(thirsty)[0].kind === 'mana');
  assert(!sated.short.mana && !adds(sated).some((a) => /^Clarity/.test(a.name)));
  for (const r of [thirsty, sated, full]) assert(adds(r).reduce((n, a) => n + a.spirit, 0) <= Math.max(0, r.free));
  console.log('spirit ok'); p.kill();
})().catch((e) => { console.error(e); p.kill(); process.exit(1); });
