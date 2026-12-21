// Way of the Stonefist: equipped gloves become Fists of Stone and each explicit modifier turns into another one.
// Path of Building does not do this, so the gloves are rewritten before it sees them. Table: web/stonefist.js (poe2db).
'use strict';
const fs = require('fs'), path = require('path');
const DATA = new Function(fs.readFileSync(path.join(__dirname, '../web/stonefist.js'), 'utf8') + ';return STONEFIST')();

const RANGE = /\((\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)\)|(\d+(?:\.\d+)?)/g;
const shape = (l) => l.replace(RANGE, '#').toLowerCase().replace(/\s+/g, ' ').trim();
const ranges = (l) => [...l.matchAll(RANGE)].map((m) => (m[3] !== undefined ? [Number(m[3]), Number(m[3])] : [Number(m[1]), Number(m[2])]));
const between = ([a, b], t) => { const d = Math.max(...[a, b].map((n) => (String(n).split('.')[1] || '').length)); return Number((a + (b - a) * t).toFixed(d)); };
// the line at a point in its ranges: 0 the worst roll, 1 the best
const at = (l, t) => l.replace(RANGE, (m, a, b) => (a === undefined ? m : String(between([Number(a), Number(b)], t))));

const ROWS = DATA.mods.map(([from, to]) => ({ from: from.map((l) => ({ shape: shape(l), ranges: ranges(l) })), to }));

// where in its range each number sits; null when the line is another modifier or outside this tier
function fit(line, want, slack = 0) {
  if (shape(line) !== want.shape) return null;
  const got = ranges(line);
  const pos = got.map(([v], i) => { const [a, b] = want.ranges[i]; const lo = Math.min(a, b), hi = Math.max(a, b); return v < lo - slack || v > hi + slack ? null : hi === lo ? 0.5 : (v - a) / (b - a); });
  return pos.includes(null) ? null : pos;
}
const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0.5);

// the explicit lines of one pair of gloves -> what they become; a line the table lacks stays as it is
function convertLines(lines) {
  const out = [], used = new Set();
  const take = (row, idx, pos) => { idx.forEach((i) => used.add(i)); out.push(...row.to.map((l) => at(l, Math.max(0, Math.min(1, mean(pos)))))); };
  // a modifier of its own first, then the two-line ones among what is left
  lines.forEach((l, i) => { for (const row of ROWS) { if (row.from.length !== 1) continue; const p = fit(l, row.from[0]); if (p) return take(row, [i], p); } });
  for (const row of ROWS) {
    if (row.from.length < 2) continue;
    const idx = [], pos = [];
    for (const want of row.from) { const i = lines.findIndex((l, j) => !used.has(j) && !idx.includes(j) && fit(l, want)); if (i < 0) break; idx.push(i); pos.push(...fit(lines[i], want)); }
    if (idx.length === row.from.length) take(row, idx, pos);
  }
  // two modifiers that add up to one line are above every tier: take the best tier of that line
  lines.forEach((l, i) => {
    if (used.has(i)) return;
    const same = ROWS.filter((r) => r.from.length === 1 && r.from[0].shape === shape(l));
    if (!same.length) return out.push(l);
    const v = mean(ranges(l).map((r) => r[0])), mid = (r) => mean(r.from[0].ranges.map(([a, b]) => (a + b) / 2));
    const row = same.reduce((a, b) => (Math.abs(mid(b) - v) < Math.abs(mid(a) - v) ? b : a));
    take(row, [i], [v > mid(row) ? 1 : 0]);
  });
  return out;
}

const KEPT = /\{(rune|enchant)\}|\((rune|enchant)\)\s*$/;
const HEADER = /^([A-Za-z][A-Za-z ]*:|--------|\{ |<|Corrupted$|Mirrored$|Sanctified$)/;
const plain = (l) => l.replace(/\{[^}]*\}/g, '').replace(/\s*\((desecrated|fractured|crafted|implicit)\)\s*$/, '').trim();
// a saved roll "+(36-40)% ..." with {range:0.75} is read as the number it stands for
const rolled = (l) => at(plain(l), Number((l.match(/\{range:([\d.]+)\}/) || [])[1] ?? 0.5));
const unescape = (s) => s.replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');

// one item, as Path of Building saves it or as the game and the trade site write it
function convertItem(text) {
  const lines = String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const r = lines.findIndex((l) => /^Rarity:/i.test(l));
  if (r < 0 || lines.some((l) => /Fists of Stone/.test(l))) return text;
  const named = /RARE|UNIQUE/i.test(lines[r]), baseAt = r + (named ? 2 : 1);
  const runeforged = /Runeforged/.test(lines[baseAt] || '');
  const base = runeforged ? 'Runeforged Fists of Stone' : 'Fists of Stone';
  const implicits = ['Evasion Rating', 'maximum Energy Shield', ...(runeforged ? ['maximum Runic Ward'] : [])]
    .map((s, i) => `Has +${i ? 1 : runeforged ? 2 : 3} to ${s} per 2 player levels`);
  const counted = lines.findIndex((l) => /^Implicits:/.test(l)), own = counted < 0 ? 0 : Number(lines[counted].split(':')[1]);
  const unique = /UNIQUE/i.test(lines[r]) && DATA.uniques[unescape(lines[r + 1] || '')];

  const head = [], tail = [], kept = [], explicit = [];
  lines.forEach((l, i) => {
    if (i === baseAt) return head.push(base);
    if (i <= r || (named && i === r + 1)) return head.push(l);
    if (i === counted || /^(Armour|Evasion|Energy Shield|Runic Ward|Requires|Requirements|LevelReq|Prefix|Suffix|Crafted|[A-Za-z]+BasePercentile)\b.*:/.test(l) || l === 'Requirements:') return;
    if (counted >= 0 && i > counted && i <= counted + own) return KEPT.test(l) ? kept.push(l) : undefined;
    if (KEPT.test(l)) return kept.push(l);
    if (/\(implicit\)\s*$/.test(l) || /^<ModRange/.test(l)) return;
    if (HEADER.test(l)) return (explicit.length ? tail : head).push(l);
    explicit.push(l);
  });
  const mods = unique ? unique.map((l) => at(l, 0.5)) : convertLines(explicit.map(rolled));
  const imp = counted >= 0 ? [`Implicits: ${kept.length + implicits.length}`, ...kept, ...implicits] : [...kept, ...implicits.map((l) => `${l} (implicit)`)];
  return [...head, ...imp, ...mods, ...tail].join('\n');
}

// only the tree in use counts: <Tree activeSpec="N">, 1-based, else the first
function has(xml) {
  const specs = String(xml).match(/<Spec\b[^<>]*>/g) || [], n = Number((String(xml).match(/<Tree\b[^<>]*?\bactiveSpec="(\d+)"/) || [])[1]);
  return /\bnodes="(?:[^"]*,)?39595[,"]/.test(specs[n - 1] || specs[0] || '');
}

// the whole build: every item some item set wears as gloves
function convertBuild(xml) {
  if (!has(xml)) return xml;
  const ids = new Set((String(xml).match(/<Slot\b[^<>]*>/g) || []).filter((t) => /\bname="Gloves"/.test(t)).map((t) => (t.match(/\bitemId="([1-9]\d*)"/) || [])[1]));
  return String(xml).replace(/(<Item id="(\d+)"[^<>]*>)([\s\S]*?)<\/Item>/g, (all, open, id, body) => (ids.has(id) ? `${open}\n${convertItem(body.replace(/<ModRange[^<>]*>/g, ''))}\n</Item>` : all));
}

module.exports = { has, convertItem, convertBuild, convertLines, DATA, shape, at };

if (require.main === module) {
  const assert = require('assert');
  assert.deepStrictEqual(convertLines(['+22 to maximum Life']), ['6% less damage taken while on Low Life']);
  assert.deepStrictEqual(convertLines(['+38% to Fire Resistance']), ['+2% to Maximum Fire Resistance', '+38% to Fire Resistance']);
  const item = 'Rarity: RARE\nGrim Grip\nDesert Cap\nEnergy Shield: 30\nImplicits: 1\n{rune}+10% to Cold Resistance\n+22 to maximum Life';
  const got = convertItem(item);
  assert(got.includes('Fists of Stone') && got.includes('6% less damage') && got.includes('{rune}') && got.includes('Implicits: 3') && !got.includes('Energy Shield: 30'), got);
  assert(convertBuild('<Spec nodes="1,2">') === '<Spec nodes="1,2">');
  const tree = (n) => `<Tree activeSpec="${n}"><Spec nodes="1,39595"></Spec><Spec nodes="2"></Spec></Tree>`;
  assert(has(tree(1)) && !has(tree(2)) && has(tree(9)) && has('<Spec nodes="39595">') && !has('<Spec nodes="139595">'));
  console.log('ok');
}
