'use strict';
// The engine skips the parts of a Path of Building refresh that only its own windows show (engine/server.lua).
// Every answer must stay what the whole refresh gives: asked of both, for a build whose main skill is on the second weapon set.
const assert = require('assert'), path = require('path'), { spawn } = require('child_process');
const engine = path.join(__dirname, '../engine'), cwd = path.join(engine, 'pob');
const gem = (name, id) => `<Gem enabled="true" nameSpec="${name}" skillId="${id}" level="14" quality="0" count="1"/>`;
const xml = `<PathOfBuilding2><Build level="60" className="Ranger" ascendClassName="None" mainSocketGroup="1" targetVersion="0_1"/>
<Skills activeSkillSet="1"><SkillSet id="1"><Skill enabled="true" mainActiveSkill="1" set1="false" set2="true">${gem('Lightning Arrow', 'LightningArrowPlayer')}</Skill>
<Skill enabled="true" mainActiveSkill="1" set1="true" set2="false">${gem('Viper Strike', 'ViperStrikePlayer')}</Skill><Skill enabled="true" mainActiveSkill="1">${gem('Herald of Ash', 'HeraldOfAshPlayer')}</Skill></SkillSet></Skills>
<Items activeItemSet="1"><Item id="1">
Rarity: NORMAL
Glass Shank
</Item><Item id="2">
Rarity: NORMAL
Crude Bow
</Item><ItemSet id="1"><Slot name="Weapon 1" itemId="1"/><Slot name="Weapon 1 Swap" itemId="2"/></ItemSet></Items>
<Config activeConfigSet="1"><ConfigSet id="1"/></Config></PathOfBuilding2>`;
// a curse whose Witchtoads read its limit: the build before it, with a lower limit in the same place, must leave nothing behind
const toads = (extra) => `<PathOfBuilding2><Build level="90" className="Witch" ascendClassName="None" mainSocketGroup="1" targetVersion="0_1"/>
<Skills activeSkillSet="1"><SkillSet id="1"><Skill enabled="true" mainActiveSkill="2">${gem('Despair', 'DespairPlayer')}${gem("Doedre's Undoing", 'SupportDoedresUndoingPlayer')}${extra}</Skill></SkillSet></Skills>
<Items activeItemSet="1"><ItemSet id="1"/></Items><Config activeConfigSet="1"><ConfigSet id="1"/></Config></PathOfBuilding2>`;
const more = toads(gem('Overabundance II', 'SupportIncreaseLimitPlayerTwo') + gem('Spell Cascade', 'SupportSpellCascadePlayer'));
async function leftovers() {
  const { createEngine } = require('../upgrade-checker/src/pobengine.js');
  const speed = async (list) => { const e = createEngine({ log: () => {}, appPath: path.join(__dirname, '../upgrade-checker'), packaged: false }); let s; for (const x of list) s = (await e.loadBuild(x)).stats; await e.stop(); return Math.round(s.TotalDPS); };
  const [alone, after, fewer] = await Promise.all([speed([more]), speed([toads(''), more]), speed([toads('')])]);
  if (process.argv[2]) console.log({ alone, after, fewer });
  assert(alone > fewer && fewer > 0, 'the limit matters to this skill'); assert.strictEqual(after, alone, 'nothing of the build before is left');
}
// a group an item no longer gives is dropped while loading, so the engine's numbers move up one: the answer keeps the file's
const gone = xml.replace('<Skill ', `<Skill enabled="true" mainActiveSkill="1" slot="Helmet" source="Item:99:Gone, Cap">${gem('Raise Shield', 'ShieldBlockPlayer')}</Skill><Skill `).replace('mainSocketGroup="1"', 'mainSocketGroup="2"');
const answers = (env) => new Promise((done, fail) => {
  const p = spawn(path.join(engine, 'host', 'pobhost.exe'), ['../server.lua'], { cwd, windowsHide: true, env: { ...process.env, ENGINE_DIR: '..', HOST_DIR: '../host', ...env } });
  const asks = [{ cmd: 'load', xml }, { cmd: 'pick', xml, set: 2 }, { cmd: 'spirit', xml, set: 2 }, { cmd: 'gems', xml, group: 2 }, { cmd: 'pick', xml: gone, set: 2 }, { cmd: 'like', xml }], got = [];
  let buf = ''; p.stdout.setEncoding('utf8'); p.on('exit', () => fail(new Error('the engine stopped')));
  p.stdout.on('data', (c) => { buf += c; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (!l.startsWith('@@')) continue; got.push(JSON.parse(l.slice(2))); if (got.length === asks.length) { p.removeAllListeners('exit'); p.kill(); done(got); } else p.stdin.write(JSON.stringify(asks[got.length]) + '\n'); } });
  p.stdin.write(JSON.stringify(asks[0]) + '\n');
});
(async () => {
  const short = await answers({}), whole = await answers({ FULL_REFRESH: '1' });
  if (process.argv[2]) console.log(JSON.stringify(short, null, 1).slice(0, 3000));
  const names = short[0].ok && short[0].skills.map((s) => s.name);
  assert(names && names.includes('Lightning Arrow') && names.includes('Viper Strike'), short[0].error || 'the skills of both weapon sets are listed');
  assert.deepStrictEqual(short, whole);
  assert.deepStrictEqual([short[1].group, short[4].group], [1, 2], 'the number in the file');
  assert.strictEqual(short[5].me.weapon, 'Bow', 'the weapon the main skill is used with, not the one in hand');
  await leftovers();
  console.log('refresh ok');
})().catch((e) => { console.error(e); process.exit(1); });
