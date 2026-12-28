'use strict';
// Corrections to Path of Building that keep our numbers within 5% of poe.ninja's. serve.js makes them at every start, because
// setup.ps1 may just have taken the files of the player's own, newer Path of Building.
// After bundling a new version run: node src/patch-pob.js   It fails when the code it expects is gone: look whether the new
// version fixed it, then drop or redo that change.
const fs = require('fs'), path = require('path');
const CHANGES = [
  // Fist of War's boost was kept on the shared total while the damage step reads each weapon's own copy, which stays 1. poe.ninja has it in.
  ['Modules/CalcOffence.lua', 2,
    'output.allMult = output.ScaledDamageEffect * output.FistOfWarDamageEffect *',
    'output.allMult = output.ScaledDamageEffect * (globalOutput.FistOfWarDamageEffect or 1) *'],
  // with part of life loss prevented, a hit was cut to what life alone can take before Runic Ward took its share: at 1 life the build outlived dozens of hits
  ['Modules/CalcDefence.lua', 1,
    '/ (1 - preventBelowHalfPercent) / (1 - output.preventedLifeLoss / 100)\n\t\t\t\tif damageThatLifeCanStillTake',
    '/ (1 - preventBelowHalfPercent) / (1 - output.preventedLifeLoss / 100) + (wardApplies and ward or 0)\n\t\t\t\tif damageThatLifeCanStillTake'],
  // stats were merged in random order, so a gem's own bonus to consumed charges reached its other lines on some starts only: always last now
  ['Modules/CalcActiveSkill.lua', 1,
    '\t\tfor stat, statValue in pairs(stats) do\n\t\t\tlocal map = set.statMap[stat]\n',
    '\t\tlocal order, last = { }, "chance_%_to_double_effect_of_removing_charges"\n\t\tfor stat in pairs(stats) do if stat ~= last then order[#order + 1] = stat end end\n\t\tif stats[last] then order[#order + 1] = last end\n\t\tfor _, stat in ipairs(order) do\n\t\t\tlocal statValue = stats[stat]\n\t\t\tlocal map = set.statMap[stat]\n'],
  // a build's first calculation used the skills the last build left in the cache: a curse trigger in the same place read that build's limit
  ['Classes/CalcsTab.lua', 1,
    '\tself.mainEnv = self.calcs.buildOutput(self.build, "MAIN")\n\tlocal charmsChanged',
    '\twipeGlobalCache()\n\tself.mainEnv = self.calcs.buildOutput(self.build, "MAIN")\n\tlocal charmsChanged'],
];
const FILES = CHANGES.map(([file]) => file);

function patch(root) {
  const gone = [];
  for (const pob of ['engine/pob', 'upgrade-checker/vendor/pob/src']) for (const [name, times, was, now] of CHANGES) {
    const file = path.join(root, pob, name);
    try {
      const text = fs.readFileSync(file, 'utf8'), crlf = (s) => (text.includes('\r\n') ? s.replace(/\n/g, '\r\n') : s), count = (s) => text.split(s).length - 1;
      if (count(crlf(now)) === times) continue;
      if (count(crlf(was)) !== times) { gone.push(`${pob}/${name}: the code to correct is not there`); continue; }
      fs.writeFileSync(file, text.replaceAll(crlf(was), () => crlf(now)));
    } catch (e) { gone.push(`${pob}/${name}: ${e.message}`); }
  }
  return gone;
}
module.exports = { patch, FILES };

if (require.main === module) {
  const gone = patch(path.join(__dirname, '..'));
  if (gone.length) { console.error(gone.join('\n')); process.exit(1); }
  console.log('patch-pob ok');
}
