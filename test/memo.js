// The trade-site memory in src/find.js: only unremembered listings are fetched (in tens), "too complex" is remembered, the oldest go first
'use strict';
const fs = require('fs'), path = require('path'), M = require('module'), assert = require('assert');
const file = path.join(__dirname, '../src/find.js');
const m = new M(file); m.filename = file; m.paths = M._nodeModulePaths(path.dirname(file));
m._compile(fs.readFileSync(file, 'utf8') + ';module.exports.__t={search,listings,keep10,memo,recall};', file);
const { search, listings, keep10, memo, recall } = m.exports.__t;
const reqs = [], complex = (o) => o && o.body && o.body.includes('complex');
global.fetch = async (url, o) => (reqs.push(url), {
  status: complex(o) ? 400 : 200, ok: !complex(o), headers: { get: () => null },
  json: async () => (/search/.test(url) ? (complex(o) ? { error: { message: 'Query is too complex' } } : { id: 'Q', result: [], total: 0 }) : { result: decodeURIComponent(url).split('/fetch/')[1].split('?')[0].split(',').map((id) => ({ id })) }),
});
(async () => {
  keep10('lid0', { id: 'id0' }); keep10('lid1', { id: 'id1' });
  const out = []; await listings({ id: 'Q' }, Array.from({ length: 12 }, (_, i) => 'id' + i), out);
  assert.strictEqual(out.length, 12); assert.strictEqual(reqs.length, 1);
  assert(/id2,id3/.test(reqs[0]) && !/id0/.test(reqs[0]), 'only the unremembered ids, in one request');
  assert((await search({ q: 'complex' })).tooComplex && (await search({ q: 'complex' })).tooComplex);
  assert.strictEqual(reqs.filter((u) => /search/.test(u)).length, 1, 'too complex is remembered');
  memo.clear(); for (let i = 0; i < 5001; i++) keep10('x' + i, i);
  assert(memo.size > 4000 && recall('x5000') === 5000, 'the oldest go, the newest stay');
  console.log('ok'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });

// the shared budget: 28 requests in five minutes, the 29th waits until the oldest leaves the window
{ const { room, spent5, BUDGET } = require('../src/find.js'); const now = Date.now(); spent5.length = 0;
  for (let i = 0; i < BUDGET; i++) spent5.push(now - 200000 + i);
  const w = room(now); assert(w > 99000 && w <= 100000, 'waits for the oldest request to leave the five minutes'); spent5.shift(); assert(room(now) === 0, 'room again'); spent5.length = 0; }
