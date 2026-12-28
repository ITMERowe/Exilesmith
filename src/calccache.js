// Every answer about the last build, kept on disk, so reopening the app on it starts no engine.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');

// files: what the answers come from besides the build; when one changes, nothing kept counts any more
function cache(file, files) {
  const key = (xml) => files.reduce((h, f) => h.update(fs.readFileSync(f)), crypto.createHash('sha1')).update(xml).digest('hex');
  // shortcut: the last few builds are kept in memory (a weapon in hand makes its own), one file for all; raise MANY if people switch between more
  const MANY = 12;
  let builds = null;
  return (xml, name, calculate) => {
    if (!builds) { try { builds = JSON.parse(fs.readFileSync(file, 'utf8')).builds; } catch (_) {} if (!Array.isArray(builds)) builds = []; }
    const k = key(xml);
    let b = builds.find((x) => x.key === k);
    builds = [b || (b = { key: k, answers: {} }), ...builds.filter((x) => x !== b)].slice(0, MANY);
    if (b.answers[name]) return Promise.resolve(b.answers[name]);
    const going = b.going || Object.defineProperty(b, 'going', { value: {} }).going; // not enumerable, so not written
    return going[name] = going[name] || calculate().then((answer) => {
      if (answer && answer.ok) { b.answers[name] = answer; try { fs.writeFileSync(file, JSON.stringify({ builds })); } catch (_) {} }
      return answer;
    }).finally(() => { delete going[name]; });
  };
}
module.exports = cache;

if (require.main === module) {
  const assert = require('assert'), dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'calc-'));
  const put = (f, t) => fs.writeFileSync(path.join(dir, f), t);
  put('server.lua', 'a'); put('manifest.xml', '1');
  const open = () => cache(path.join(dir, 'last.json'), ['server.lua', 'manifest.xml'].map((f) => path.join(dir, f)));
  let run = open(), n = 0;
  const ask = (xml, ok = true, name = 'load') => run(xml, name, async () => ({ ok, n: ++n }));
  (async () => {
    assert.strictEqual((await ask('x')).n, 1);
    assert.strictEqual((await ask('x')).n, 1); // same build: not calculated again
    assert.strictEqual((await ask('y')).n, 2); // another build
    put('manifest.xml', '2');
    assert.strictEqual((await ask('y')).n, 3); // Path of Building updated
    put('server.lua', 'b');
    assert.strictEqual((await ask('y')).n, 4); // our bridge changed
    await ask('z', false);
    assert.strictEqual((await ask('z', false)).n, 6); // a failure is never kept
    assert.strictEqual((await ask('y', true, 'tree')).n, 7); // another question about the same build
    const both = await Promise.all([ask('y', true, 'gems'), ask('y', true, 'gems')]);
    assert.deepStrictEqual(both.map((a) => a.n), [8, 8]); // asked twice at once: worked out once
    run = open();
    assert.deepStrictEqual([(await ask('y')).n, (await ask('y', true, 'tree')).n], [4, 7]); // app reopened
    fs.rmSync(dir, { recursive: true });
    console.log('calccache ok');
  })().catch((e) => { console.error(e); process.exit(1); });
}
