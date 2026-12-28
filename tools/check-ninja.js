// Our damage and effective HP against the ones in poe.ninja's own exports: as exported, and without the settings those hold,
// as a build from Path of Building comes in. Run after any change to the calculation: node tools/check-ninja.js <folder of exports>
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const { asNinja } = require('../src/find.js'), { createEngine } = require('../upgrade-checker/src/pobengine.js');
const dir = process.argv[2], root = path.join(__dirname, '..'), cwd = path.join(root, 'engine/pob');
const files = fs.readdirSync(dir).filter((f) => f.endsWith(".xml") && f.match(process.argv[3] || "")), rows = [];
const off = (a, b) => (b ? (a / b - 1) * 100 : 0), saved = (xml, k) => +(xml.match(new RegExp(`stat="${k}" value="([^"]*)"`)) || [])[1] || 0;
const names = (xml) => [...xml.matchAll(/<Input\b[^<>]*\bname="([^"]*)"/g)].map((m) => m[1]).filter((n) => !/^(skill_number|misc_buffMode)$/.test(n));
(async () => {
  let i = 0;
  await Promise.all([1, 2, 3].map(async () => {
    const host = spawn(path.join(root, 'engine/host/pobhost.exe'), ['../server.lua'], { cwd, windowsHide: true, env: { ...process.env, ENGINE_DIR: '..', HOST_DIR: '../host' } });
    const engine = createEngine({ log: () => {}, appPath: path.join(root, 'upgrade-checker'), packaged: false });
    let buf = '', next; host.stdout.setEncoding('utf8');
    host.stdout.on('data', (c) => { buf += c; let k; while ((k = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, k); buf = buf.slice(k + 1); if (l.startsWith('@@')) next(JSON.parse(l.slice(2))); } });
    const calc = async (xml) => { const s = (await engine.loadBuild(xml)).stats; return [s.CombinedDPS || s.TotalDPS || 0, s.TotalEHP, s.Speed]; };
    while (i < files.length) {
      const f = files[i++], xml = fs.readFileSync(path.join(dir, f), 'utf8'), plain = xml.replace(/<Input\b[^<>]*\/>/g, '');
      const all = saved(xml, 'CombinedDPS') || (saved(xml, 'TotalDPS') && (saved(xml, 'AverageDamage') || saved(xml, 'AverageHit'))), ehp = saved(xml, 'TotalEHP'), ours = await calc(xml);
      const want = [[all, all + saved(xml, 'TotalDotDPS')].sort((p, q) => Math.abs(p - ours[0]) - Math.abs(q - ours[0]))[0], ehp]; // skills rated per use have damage over time added by us
      const r = await new Promise((ok) => { next = ok; host.stdin.write(JSON.stringify({ cmd: 'fight', xml: plain }) + '\n'); });
      if (!r.ok) throw new Error(`${f}: ${r.error}`);
      const guess = asNinja(plain, r.on), a = names(xml), b = names(guess);
      const [x, y] = [ours, await calc(guess)].map((v) => v.slice(0, 2).map((n, k) => off(n, want[k])));
      rows.push({ f: f.slice(0, -4), x, y, less: a.filter((n) => !b.includes(n)), more: b.filter((n) => !a.includes(n)) });
    }
    host.kill(); await engine.stop();
  }));
  const good = (k, n) => rows.filter((r) => Math.abs(r[k][n]) <= 5).length;
  for (const [k, what] of [['x', 'as exported'], ['y', 'without their settings']]) console.log(`${what}: damage ${good(k, 0)} of ${rows.length}, effective HP ${good(k, 1)} of ${rows.length} within 5%`);
  for (const r of rows.sort((a, b) => a.f.localeCompare(b.f))) for (const k of ['x', 'y']) if (r[k].some((v) => Math.abs(v) > 5)) console.log(' ', r.f, k === 'x' ? 'exported' : 'plain', 'damage', r[k][0].toFixed(1) + '%', 'ehp', r[k][1].toFixed(1) + '%', k === 'y' ? `missing: ${r.less} | extra: ${r.more}` : '');
})().catch((e) => { console.error(e); process.exit(1); });
