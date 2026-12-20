# How poe2-upgrade-checker finds upgrades

From reading the code (commit a27b4f5). Paths are inside `upgrade-checker/`.

## 1. It picks the stats itself
(`vendor/pob/src/Classes/TradeQueryGenerator.lua`, `src/features/pob.js`)

- Path of Building puts a blank base of your current item in the slot.
- It adds every explicit and implicit mod that can roll there, one at a time, at a middle roll (runes off).
- `gain = (0.6 x new DPS / old DPS + 0.4 x new EHP / old EHP) x 1000`, minus the blank item's score.
- `weight = gain / roll`. Mods that gain nothing are dropped. "+ level of skills" gets in by itself when it raises damage.
- Minimum for the weighted search: half the score of your current item's mods.
- Resistances you are short of are boosted.

## 2. Search
- Top 30 stats; on "too complex" it shrinks to 15, 10, 7, 5, 3.
- Price and level cap come from saved settings. No attribute or DPS filters.
- Over 10,000 matches raises the minimum; under 20 halves it.
- If Path of Building mode fails, "gear mode" uses a stat table; signed out its last step is
  "at least N of 5 key stats at half a good roll", cheapest first (`src/core/trade/queries.js`).

## 3. Judge every listing
(`src/core/pobverdict.js`)

- The listing is equipped in your build and Path of Building recalculates. Item text is never compared.
- `score = 0.6 x damage % + 0.4 x EHP % + 0.5 per resistance point toward cap + 0.3 per movement speed %`
- 3+ upgrade, 1+ small, -1 or less downgrade. Losing 5%+ damage or a capped resistance overrides it.
- First 20 listings, 10 more on "Load more". Rings are tried in both slots.
- Quality and runes of listings are not adjusted.

## Where our version differs (biggest first)
1. We search for your current item's mods plus minimums, all required. Theirs uses Path of Building's weights.
2. Hard DPS / resistance / defence minimums shrink the results.
3. We read the 20 cheapest; their weighted search returns the best scoring first.
4. No automatic loosening when nothing is found.
5. Damage weight is always TotalDPS (wrong for damage over time and minions).
6. Only one ring slot is tried.

## Bugs found in ours
- `find.js` reuses a cached query without reloading the build: after loading another character and going back,
  listings can be judged against the wrong build.
- `/api/verdict` lacks the trade-off rule, so it can say "upgrade" while damage or EHP drops.
- Trade listings lose "Grants Skill" lines (sceptres, staves, wands). Unconfirmed.

Not checked: nothing was searched on the trade site. An agent reported that their Path of Building mode
fails on this vendored copy (`pob.js:292` expects a `.query` wrapper); not confirmed by running their app.
