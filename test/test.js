'use strict';
const assert = require('assert'), http = require('http');
const { waitFor, paced, sent, bare } = require('../src/find.js');

// rate limiter: headers are "max:period:penalty", state is "used:period:blocked"
const limits = (state) => new Headers({ 'x-rate-limit-rules': 'Ip', 'x-rate-limit-ip': '8:10:60', 'x-rate-limit-ip-state': state });
assert.strictEqual(waitFor(new Headers()), 0);
assert.strictEqual(waitFor(limits('6:10:0')), 0);
assert.strictEqual(waitFor(limits('7:10:0')), 10000); // one left in the window
assert.strictEqual(waitFor(limits('1:10:60')), 60000); // already blocked

assert.strictEqual(paced(1000), 0);
for (let i = 0; i < 15; i++) sent.push(1000 + i);
assert.strictEqual(paced(2000), 59000);
assert(paced(61000) <= 0);

// bare: only the worn amulet loses its anointment
const build = '<Items activeItemSet="1"><Item id="1">\nAmulet\nImplicits: 1\n{enchant}Allocates Heavy Buffer\n</Item><ItemSet id="1"><Slot name="Amulet" itemId="1"/></ItemSet></Items>';
assert(!bare(build).includes('Allocates') && bare(build).includes('Implicits: 0'));
assert.strictEqual(bare('<Items></Items>'), '<Items></Items>');

// Host/Origin check, against the server itself on loopback
process.env.PORT = process.env.PORT || '8851';
const port = +process.env.PORT, server = require('../src/serve.js');
const get = (headers) => new Promise((ok, no) => http.get({ host: '127.0.0.1', port, path: '/api/ping', headers, agent: false }, (r) => { r.resume(); ok(r.statusCode); }).on('error', no));
server.on('listening', async () => {
  try {
    const host = `127.0.0.1:${port}`;
    assert.strictEqual(await get({ host }), 200);
    assert.strictEqual(await get({ host: `localhost:${port}`, origin: `http://localhost:${port}` }), 200);
    assert.strictEqual(await get({ host: `evil.example:${port}` }), 403);
    assert.strictEqual(await get({ host, origin: 'http://evil.example' }), 403);
    assert.strictEqual(await get({ host, origin: 'null' }), 403);
    console.log('ok');
  } catch (e) { console.error(e); process.exitCode = 1; }
  server.close();
});
