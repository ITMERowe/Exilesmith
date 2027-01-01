'use strict';
// Damage over time and companion damage in the total, asked of the real engine: Path of Building leaves it out for skills it rates per use.
const assert = require('assert'), path = require('path'), { spawn } = require('child_process');
const engine = path.join(__dirname, '../engine'), cwd = path.join(engine, 'pob');
const build = (skill, gem, mods, supports = []) => `<PathOfBuilding2><Build level="60" className="Shadow" ascendClassName="None" mainSocketGroup="1" targetVersion="0_1"/>
<Skills activeSkillSet="1"><SkillSet id="1"><Skill enabled="true" mainActiveSkill="1"><Gem enabled="true" nameSpec="${skill}" skillId="${gem}" level="14" quality="0" count="1"/>${supports.map(([name, id]) => `<Gem enabled="true" nameSpec="${name}" skillId="${id}" level="1" quality="0" count="1"/>`).join('')}</Skill></SkillSet></Skills>
<Items activeItemSet="1"><Item id="1">
Rarity: NORMAL
Glass Shank
</Item><ItemSet id="1"><Slot name="Weapon 1" itemId="1"/></ItemSet></Items>
<Config activeConfigSet="1"><ConfigSet id="1"><Input name="customMods" string="${mods}"/><Input name="multiplierRage" number="30"/></ConfigSet></Config></PathOfBuilding2>`;
const p = spawn(path.join(engine, 'host', 'pobhost.exe'), ['../server.lua'], { cwd, windowsHide: true, env: { ...process.env, ENGINE_DIR: '..', HOST_DIR: '../host' } });
let buf = '', next; p.stdout.setEncoding('utf8');
p.stdout.on('data', (c) => { buf += c; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (l.startsWith('@@')) next(JSON.parse(l.slice(2))); } });
const ask = (req) => new Promise((ok) => { next = ok; p.stdin.write(JSON.stringify(req) + '\n'); });
(async () => {
  const r = await ask({ cmd: 'load', xml: build('Viper Strike', 'ViperStrikePlayer', '100% chance to Poison on Hit') });
  const o = r.ok && r.skills.find((s) => s.name === 'Viper Strike')?.out;
  if (process.argv[2]) console.log(JSON.stringify(r, null, 1).slice(0, 4000));
  assert(o, r.error || 'Viper Strike is calculated');
  assert(o.PoisonDPS > 0 && o.CombinedDPS >= o.TotalDotDPS + o.AverageDamage - 1, 'poison is part of the total');
  // a companion does the hitting: its damage is shown, under the name of the beast you tamed; life stays yours
  const c = await ask({ cmd: 'load', xml: build('Companion: Zekoa, the Headcrusher', 'SummonBeastPlayer', '').replace('<Gem ', '<Gem gemId="Metadata/Items/Gems/SkillGemSummonBeast" skillMinion="Metadata/Monsters/Quadrilla/QuadrillaBossMinion2" skillMinionSkill="1" ').replace('targetVersion="0_1"/>', 'targetVersion="0_1"><BeastCompanion id="Metadata/Monsters/Quadrilla/QuadrillaBossMinion2"/></Build>') });
  const z = c.ok && c.skills.find((s) => s.name === 'Companion: Zekoa, the Headcrusher')?.out;
  assert(z, c.error || 'the companion keeps its name'); assert(z.CombinedDPS > 0 && z.TotalDPS > 0 && z.Speed > 0, 'its damage is shown'); assert.strictEqual(z.Life, o.Life);
  // a group an item no longer gives is dropped while loading: the main skill moves up one, and still knows its number in the file
  const d = await ask({ cmd: 'load', xml: build('Viper Strike', 'ViperStrikePlayer', '').replace('<Skill ', '<Skill enabled="true" mainActiveSkill="1" slot="Helmet" source="Item:99:Gone, Cap"><Gem enabled="true" nameSpec="Raise Shield" skillId="ShieldBlockPlayer" level="1" quality="0" count="1"/></Skill><Skill ').replace('mainSocketGroup="1"', 'mainSocketGroup="2"') });
  const v = d.ok && d.skills.find((s) => s.name === 'Viper Strike'); assert(v, d.error); assert.deepStrictEqual([v.group, v.inFile, d.main], [1, 2, 1]);
  // Rageforged spends Rage on every use: offered only when the build gains that much
  const others = [['Escalating Poison', 'SupportEscalatingPoisonPlayer'], ['Ancestral Call II', 'SupportAncestralCallPlayerTwo'], ['Chaos Attunement', 'SupportAddedChaosDamagePlayer']]; // else these fill the three places
  const rage = async (regen) => { const g = await ask({ cmd: 'gems', group: 1, xml: build('Viper Strike', 'ViperStrikePlayer', `Regenerate ${regen} Rage per second`, others) }); assert(g.ok, g.error); return JSON.stringify([g.sockets, g.pair]).includes('Rageforged'); };
  assert.strictEqual(await rage(1), false); assert.strictEqual(await rage(200), true);
  // from 20% penetration no more of it is suggested, by a support or as an anointment; below that it still is
  const cold = (pen) => build('Viper Strike', 'ViperStrikePlayer', `Adds 400 to 500 Cold Damage to Attacks\nDamage Penetrates ${pen}% Cold Resistance`, others).replace('<Input ', '<Input name="enemyColdResist" number="75"/><Input ');
  const offers = async (pen) => {
    const g = await ask({ cmd: 'gems', group: 1, xml: cold(pen) }), a = await ask({ cmd: 'anoint', xml: cold(pen) }), l = await ask({ cmd: 'load', xml: cold(pen) });
    assert(g.ok, g.error); assert(a.ok, a.error); assert.strictEqual(l.pen.Elemental, pen);
    // Viper Strike is a dagger skill: a passive that is only for other weapons is not offered, one for daggers is
    const only = (re) => a.results.some((n) => n.stats.every((s) => re.test(s)));
    assert.deepStrictEqual([only(/with (Quarterstaves|Bows|Crossbows|Spears|Axes|Maces|Swords|Flails)/), a.results.some((n) => n.stats.some((s) => /with Daggers/.test(s)))], [false, true]);
    return [/"name":"(Elemental|Cold) Penetration/.test(JSON.stringify([g.sockets, g.pair])), a.results.some((n) => n.stats.some((s) => /Penetrates \d+% Cold/.test(s)))];
  };
  assert.deepStrictEqual(await offers(19), [true, true]); assert.deepStrictEqual(await offers(20), [false, false]);
  // a banner you plant is named, with what is left of the resistances without it; one Enduring Legacy holds up is not
  const gem = (name, id) => `<Gem enabled="true" nameSpec="${name}" skillId="${id}ReservationPlayer" gemId="Metadata/Items/Gem${id === 'EnduringLegacy' ? 's' : ''}/SkillGem${id}${id === 'EnduringLegacy' ? 'Reservation' : ''}" level="14" quality="0" count="1"/>`;
  const flags = async (held, up) => (await ask({ cmd: 'load', xml: build('Viper Strike', 'ViperStrikePlayer', '+200% to all Elemental Resistances')
    .replace('</SkillSet>', `<Skill enabled="true" mainActiveSkill="1">${held ? gem('Enduring Legacy', 'EnduringLegacy') : ''}${gem('Dread Banner', 'DreadBanner')}</Skill></SkillSet>`)
    .replace('<Input ', `<Input name="bannerPlanted" boolean="${up}"/><Input `) })).banner;
  const dread = await flags(false, true);
  assert.deepStrictEqual(dread.names, ['Dread Banner']); assert(dread.res.Fire.max > 0 && dread.res.Fire.left === 75, JSON.stringify(dread));
  assert.deepStrictEqual([await flags(true, true), await flags(false, false)], [undefined, undefined]);
  console.log('dots ok'); p.kill();
})().catch((e) => { console.error(e); p.kill(); process.exit(1); });
