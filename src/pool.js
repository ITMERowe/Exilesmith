'use strict';
const os = require('os');

// Jobs for one or two engines of a kind, handed out in order. The second starts only while the first is busy and
// memory is plentiful (an engine takes about 0.5 GB), and goes again after 30 idle seconds.
const spare = () => os.cpus().length >= 4 && os.freemem() > 2e9;
function pool(engines, room = spare) {
  const queue = [];
  const next = () => engines.forEach((e, i) => {
    if (e.busy || (i && !e.on && !room())) return;
    const n = queue.findIndex((q) => !i || !q.first);
    if (n < 0) return;
    const [{ job, ok }] = queue.splice(n, 1);
    clearTimeout(e.rest); e.busy = e.on = true;
    ok(Promise.resolve().then(() => job(e)).finally(() => {
      e.busy = false;
      if (i) { e.rest = setTimeout(() => { e.on = false; e.stop(); }, 30000); e.rest.unref(); }
      next();
    }));
  });
  // first: only the first engine may take it. ahead: before all that waits
  return (job, first, ahead) => new Promise((ok) => { queue[ahead ? 'unshift' : 'push']({ job, ok, first }); next(); });
}
module.exports = pool;

if (require.main === module) {
  const assert = require('assert'), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  (async () => {
    for (const room of [true, false]) {
      const engines = [{ name: 'a', stop() {} }, { name: 'b', stop() {} }], run = pool(engines, () => room), who = [];
      let now = 0, most = 0;
      const job = async (e) => { who.push(e.name); most = Math.max(most, ++now); await wait(10); now--; return e.name; };
      const got = await Promise.all([run(job), run(job), run(job, true), run(job)]);
      assert.strictEqual(most, room ? 2 : 1); // a second engine only with room for it
      assert.strictEqual(got[2], 'a'); // a job for the first engine never goes to the second
      if (!room) assert(!who.includes('b'));
      const order = [], say = (n) => async () => { await wait(5); order.push(n); };
      await Promise.all([run(say(1), true), run(say(2), true), run(say(3), true), run(say('ahead'), true, true)]);
      assert.deepStrictEqual(order, [1, 'ahead', 2, 3]);
      await assert.rejects(run(async () => { throw new Error('no'); }), /no/);
      assert.strictEqual(await run(job), 'a'); // a failed job frees its engine
    }
    console.log('pool ok');
  })().catch((e) => { console.error(e); process.exit(1); });
}
