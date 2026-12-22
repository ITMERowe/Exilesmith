// Builds src/limited.json: every augment that says "Limited to: 1" (only one can be worn), with the modifier line it gives in each kind of
// gear and the trade stat it searches as. Run by hand when the augment list changes: node tools/build-limited.js
// It reads poe2db.tw/us/Augment once; the app never fetches it. Stat ids come from web/tradestats.js (the "rune." ones).
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const RUNE = new Function(fs.readFileSync(path.join(ROOT, 'web/tradestats.js'), 'utf8') + ';return TRADE_OTHER.augment')();
const dec = (s) => s.replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ');
// the same wording the page uses to tie a line to its stat (build-viewer.html, itemMods)
const keyOf = (t) => t.replace(/\d+(\.\d+)?/g, '#').replace(/^\+/, '').toLowerCase().replace(/[^a-z0-9#%]+/g, ' ').trim();

function parse(html) {
  const sec = html.slice(html.indexOf('id="AugmentItem"'), html.indexOf('id="AugmentRef"'));
  return sec.split('<div class="col"><div class="d-flex border-top rounded">').slice(1).map((c) => {
    const body = c.slice(c.indexOf('>', c.indexOf('flex-grow-1 ms-2')) + 1).replace(/<\/a>(?=<div)/g, '</a>\n').replace(/ data-hover="[^"]*"/g, '').replace(/ data-hover='[^']*'/g, '');
    const lines = dec(body.replace(/<\/(div|p)>/g, '\n').replace(/<[^>]+>/g, '')).split('\n').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const limit = (lines.find((l) => /^Limited to:/.test(l)) || '').replace(/^Limited to:\s*/, '') || null;
    // "Label, Other label: line"; everything after "Bonded:" only counts when bonded, so it is left out
    const by = {};
    let bonded = false;
    for (const l of lines.slice(1)) {
      if (/^Bonded:/.test(l)) { bonded = true; continue; }
      const m = !bonded && l.match(/^([A-Z][A-Za-z' ]+(?:(?:, | or )[A-Z][A-Za-z' ]+)*):\s(.+)$/);
      if (m && !/^(Stack Size|Limited to|Requires)$/.test(m[1])) for (const lab of m[1].split(/, | or /)) (by[lab] = by[lab] || []).push(m[2]);
    }
    return { name: lines[0], limit, by };
  }).filter((x) => x.name);
}

(async () => {
  const html = await (await fetch('https://poe2db.tw/us/Augment', { headers: { 'User-Agent': 'Mozilla/5.0' } })).text();
  const items = parse(html);
  const group = (x) => (/Ancient Augment|Aldur/.test(x.limit || '') ? x.limit.replace(/^1 /, '') : x.name);
  // each effect of a line (a line can hold several, joined by ", ") with its stat id and signed number
  const effects = (line) => line.split(', ').map((p) => {
    const n = p.match(/[+-]?\d+(\.\d+)?/g) || [];
    return { key: keyOf(p), id: RUNE[keyOf(p)] || null, num: n.length === 1 ? Number(n[0].replace(/^\+/, '')) : null };
  });
  // who gives each stat, and each stat at each value, among all augments (limited or not)
  const users = new Map(), valued = new Map();
  for (const x of items) for (const l of Object.values(x.by).flat()) for (const e of effects(l)) if (e.id) {
    (users.get(e.id) || users.set(e.id, new Set()).get(e.id)).add(group(x));
    (valued.get(e.id + '|' + e.num) || valued.set(e.id + '|' + e.num, new Set()).get(e.id + '|' + e.num)).add(group(x));
  }
  const out = {};
  for (const x of items.filter((i) => i.limit)) {
    const g = group(x), by = {};
    for (const [lab, lines] of Object.entries(x.by)) {
      const list = [];
      for (const l of lines) for (const e of effects(l)) {
        // id: only this augment (or its group) gives the stat; val: the stat is shared but not at this value; none: neither is safe to hide by
        const kind = !e.id ? 'none' : [...users.get(e.id)].every((u) => u === g) ? 'id' : e.num !== null && [...valued.get(e.id + '|' + e.num)].every((u) => u === g) ? 'val' : 'none';
        list.push([e.key, e.id, kind, e.num]);
      }
      if (list.length) by[lab] = list;
    }
    out[x.name] = { g, by };
  }
  const kinds = {};
  for (const a of Object.values(out)) for (const l of Object.values(a.by).flat()) kinds[l[2]] = (kinds[l[2]] || 0) + 1;
  fs.writeFileSync(path.join(ROOT, 'src/limited.json'), JSON.stringify({ read: new Date().toISOString().slice(0, 10), augments: out }));
  console.log('augments', Object.keys(out).length, 'lines by kind', kinds, 'without any line', Object.values(out).filter((a) => !Object.keys(a.by).length).length);
})();
