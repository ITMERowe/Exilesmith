'use strict';
// Supports for Spirit skills, asked of the real engine: a caster who runs out of mana gets Clarity, one who does not is
// not offered it, and nothing is offered that needs more Spirit than there is.
const assert = require('assert'), path = require('path'), { spawn } = require('child_process');
const engine = path.join(__dirname, '../engine'), cwd = path.join(engine, 'pob');
const FIRE = '<Gem enabled="true" nameSpec="Fireball" skillId="FireballPlayer" gemId="Metadata/Items/Gem/SkillGemFireball" level="14" quality="0" count="1"/>', VIPER = '<Gem enabled="true" nameSpec="Viper Strike" skillId="ViperStrikePlayer" level="14" quality="0" count="1"/>';
const build = (mods, main = FIRE) => `<PathOfBuilding2><Build level="60" className="Sorceress" ascendClassName="None" mainSocketGroup="1" targetVersion="0_1"/>
<Skills activeSkillSet="1"><SkillSet id="1">
<Skill enabled="true" mainActiveSkill="1">${main}</Skill>
<Skill enabled="true" mainActiveSkill="1"><Gem enabled="true" nameSpec="Convalescence" skillId="ConvalescencePlayer" gemId="Metadata/Items/Gems/SkillGemConvalescence" level="10" quality="0" count="1"/></Skill>
</SkillSet></Skills><Config activeConfigSet="1"><ConfigSet id="1"><Input name="customMods" string="${mods}"/></ConfigSet></Config></PathOfBuilding2>`;
const p = spawn(path.join(engine, 'host', 'pobhost.exe'), ['../server.lua'], { cwd, windowsHide: true, env: { ...process.env, ENGINE_DIR: '..', HOST_DIR: '../host' } });
let buf = '', next; p.stdout.setEncoding('utf8');
p.stdout.on('data', (c) => { buf += c; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (l.startsWith('@@')) next(JSON.parse(l.slice(2))); } });
const ask = (mods, main) => new Promise((ok) => { next = ok; p.stdin.write(JSON.stringify({ cmd: 'spirit', xml: build(mods, main), set: 1 }) + '\n'); });
(async () => {
  const adds = (r) => { assert(r.ok, r.error); assert.strictEqual(r.skills.length, 1); return Array.isArray(r.skills[0].adds) ? r.skills[0].adds : []; };
  const thirsty = await ask('+200 to Spirit'), sated = await ask('+200 to Spirit\nRegenerate 5000 Mana per second'), full = await ask('+1 to Spirit');
  if (process.argv[2]) console.log(JSON.stringify([thirsty, sated, full], null, 1));
  assert(thirsty.short.mana.cost > thirsty.short.mana.back);
  assert(/^Clarity/.test(adds(thirsty)[0].name) && adds(thirsty)[0].kind === 'mana');
  assert(!sated.short.mana && !adds(sated).some((a) => /^Clarity/.test(a.name)));
  const sum = (list) => (Array.isArray(list) ? list : []).reduce((n, a) => n + a.spirit, 0);
  // room for the supports or for a Herald, not for both
  const plenty = await ask('+230 to Spirit', VIPER), tight = await ask('+90 to Spirit', VIPER);
  assert(sum(plenty.take) > 0 && sum(adds(plenty)) + sum(plenty.take) > tight.free, 'more is worth having than fits');
  for (const r of [thirsty, sated, full, plenty, tight]) assert(sum(adds(r)) + sum(r.take) <= Math.max(0, r.free), 'all of it fits in the free Spirit');
  console.log('spirit ok'); p.kill();
})().catch((e) => { console.error(e); p.kill(); process.exit(1); });
