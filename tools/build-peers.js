// Writes engine/peers.lua: what top builds take, without the players' names.
// node tools/build-peers.js <folder of Path of Building XML files>
'use strict';
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..'), engine = path.join(ROOT, 'engine'), cwd = path.join(engine, 'pob'), dir = process.argv[2];
const TREE = new Function(fs.readFileSync(path.join(ROOT, 'web/tree.js'), 'utf8') + ';return TREE')().nodes;
const attrs = (s) => Object.fromEntries([...s.matchAll(/([\w:]+)="([^"]*)"/g)].map((m) => [m[1], text(m[2])]));
const text = (s) => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&(apos|#39);/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const { norm } = require('../src/find.js');
const stem = (n) => n.replace(/\s+[IVX]+$/, '');
const active = (xml, tag, holder, attr) => { const all = [...xml.matchAll(new RegExp(`<${tag} ([^>]*)>([\\s\\S]*?)</${tag}>`, 'g'))], id = (xml.match(new RegExp(`<${holder} [^>]*${attr}="(\\d+)"`)) || [])[1]; return all.find((m) => attrs(m[1]).id === id) || all[0]; };
function takes(xml) {
  const main = Number(attrs(xml.match(/<Build [^>]*>/)[0]).mainSocketGroup), specs = [...xml.matchAll(/<Spec ([^>]*)>/g)];
  const spec = specs[Number((xml.match(/activeSpec="(\d+)"/) || [])[1] || 1) - 1] || specs[0];
  const nodes = attrs(spec[1]).nodes.split(',').map((n) => TREE[n]).filter((n) => n && !n[4] && (n[2] === 1 || n[2] === 2)).map((n) => n[3]);
  const items = Object.fromEntries([...xml.matchAll(/<Item ([^>]*)>([\s\S]*?)<\/Item>/g)].map((m) => [attrs(m[1]).id, text(m[2].replace(/<[^>]*>/g, ''))]));
  const uniques = {}, rares = {}, anoints = [];
  for (const m of active(xml, 'ItemSet', 'Items', 'activeItemSet')[2].matchAll(/<Slot ([^>]*)>/g)) {
    const s = attrs(m[1]), it = items[s.itemId], lines = it && it.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines || !/^(Weapon [12]|Helmet|Body Armour|Gloves|Boots|Belt|Amulet|Ring [123])$/.test(s.name)) continue;
    if (/Rarity: (UNIQUE|RELIC)/.test(it)) uniques[s.name.replace(/^(Ring) \d$/, '$1')] = lines[1];
    if (/Rarity: RARE/.test(it)) (rares[s.name.replace(/^(Ring) \d$/, '$1')] ??= []).push(...lines.slice(lines.findIndex((l) => /^Implicits:/.test(l)) + 1)
      .filter((l) => /\d/.test(l) && !/rune\}|enchant\}|^\w[\w ]*: /.test(l)).map((l) => norm(l.replace(/\{[^}]*\}/g, '').replace(/\(?-?[\d.]+-[\d.]+\)/g, '1'))));
    if (s.name === 'Amulet') for (const a of it.matchAll(/Allocates ([^\n(]+)/g)) anoints.push(a[1].trim());
  }
  const skills = {}, mainSup = [];
  [...active(xml, 'SkillSet', 'Skills', 'activeSkillSet')[2].matchAll(/<Skill ([^>]*)>([\s\S]*?)<\/Skill>|<Skill ([^>]*)\/>/g)].forEach((m, i) => {
    if (attrs(m[1] || m[3]).enabled === 'false') return;
    const gems = [...(m[2] || '').matchAll(/<Gem ([^>]*)>/g)].map((g) => attrs(g[1])).filter((g) => g.enabled !== 'false');
    const sup = gems.filter((g) => /Support/.test(g.skillId || '')).map((g) => stem(g.nameSpec));
    if (i + 1 === main) mainSup.push(...sup);
    for (const g of gems) if (!/Support/.test(g.skillId || '') && g.nameSpec) (skills[g.nameSpec.replace(/^Companion:.*/, 'Companion')] ??= []).push(...sup);
  });
  return { nodes, anoints, main: mainSup, skills, uniques, rares };
}
const q = (s) => JSON.stringify(s), set = (a) => `{${[...new Set(a)].sort().map((n) => `[${q(n)}]=true`).join(',')}}`;
const map = (o, f) => `{${Object.keys(o).sort().map((k) => `[${q(k)}]=${f(o[k])}`).join(',')}}`;
module.exports = { takes };
if (require.main === module) (async () => {
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.xml')).sort(), out = [];
  const { squireNear } = require('../src/find.js');
  let i = 0;
  await Promise.all([1, 2, 3].map(async () => {
    const p = spawn(path.join(engine, 'host', 'pobhost.exe'), ['../server.lua'], { cwd, windowsHide: true, env: { ...process.env, ENGINE_DIR: '..', HOST_DIR: '../host' } });
    let buf = '', next; p.stdout.setEncoding('utf8');
    p.stdout.on('data', (c) => { buf += c; let k; while ((k = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, k); buf = buf.slice(k + 1); if (l.startsWith('@@')) next(JSON.parse(l.slice(2))); } });
    while (i < files.length) {
      const n = i++, raw = fs.readFileSync(path.join(dir, files[n]), 'utf8');
      const r = await new Promise((ok) => { next = ok; p.stdin.write(JSON.stringify({ cmd: 'like', alone: true, xml: squireNear(raw) }) + '\n'); });
      if (!r.ok) { console.error(files[n], r.error); continue; }
      const m = r.me, t = takes(raw);
      out[n] = `{id=${n + 1},skill=${q(m.skill)},kind=${q(m.kind)},weapon=${q(m.weapon)},class=${q(m.class)},dot=${m.dot},types=${map(m.types, String)},nodes=${set(t.nodes)},anoints=${set(t.anoints)},main=${set(t.main)},skills=${map(t.skills, set)},uniques=${map(t.uniques, q)},rares=${map(t.rares, set)}}`;
    }
    p.kill();
  }));
  if (out.filter(Boolean).length < files.length) return process.exit(1); // a part of them must not replace the whole
  fs.writeFileSync(path.join(engine, 'peers.lua'), `-- generated by tools/build-peers.js: what ${out.filter(Boolean).length} top builds take\nreturn {\n${out.filter(Boolean).join(',\n')}\n}\n`);
  console.log(out.filter(Boolean).length, 'builds');
})();
