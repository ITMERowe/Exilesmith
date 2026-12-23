// The last calculation, kept on disk, so reopening the app on the same build starts no engine.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');

// everything the numbers come from: the build as sent, our bridge and Path of Building's version
function cache(file, engine) {
  const key = (xml) => ['server.lua', 'pob/manifest.xml'].reduce((h, f) => h.update(fs.readFileSync(path.join(engine, f))), crypto.createHash('sha1')).update(xml).digest('hex');
  return async (xml, calculate) => {
    if (!file) return calculate();
    const k = key(xml);
    try { const c = JSON.parse(fs.readFileSync(file, 'utf8')); if (c.key === k) return c.answer; } catch (_) {}
    const answer = await calculate();
    if (answer && answer.ok) try { fs.writeFileSync(file, JSON.stringify({ key: k, answer })); } catch (_) {}
    return answer;
  };
}
module.exports = cache;

if (require.main === module) {
  const assert = require('assert'), dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'calc-'));
  fs.mkdirSync(path.join(dir, 'pob'));
  const put = (f, t) => fs.writeFileSync(path.join(dir, f), t);
  put('server.lua', 'a'); put('pob/manifest.xml', '1');
  const run = cache(path.join(dir, 'last.json'), dir);
  let n = 0;
  const ask = (xml, ok = true) => run(xml, async () => ({ ok, n: ++n }));
  (async () => {
    assert.strictEqual((await ask('x')).n, 1);
    assert.strictEqual((await ask('x')).n, 1); // same build: not calculated again
    assert.strictEqual((await ask('y')).n, 2); // another build
    put('pob/manifest.xml', '2');
    assert.strictEqual((await ask('y')).n, 3); // Path of Building updated
    put('server.lua', 'b');
    assert.strictEqual((await ask('y')).n, 4); // our bridge changed
    await ask('z', false);
    assert.strictEqual((await ask('z', false)).n, 6); // a failure is never kept
    fs.rmSync(dir, { recursive: true });
    console.log('calccache ok');
  })().catch((e) => { console.error(e); process.exit(1); });
}
