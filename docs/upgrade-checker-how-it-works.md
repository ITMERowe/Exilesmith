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

## Where Exilesmith differs now (2026-12-27)

What we do is in [POE2-KNOWLEDGE.md](POE2-KNOWLEDGE.md), "How Exilesmith calculates". The main differences:

1. Our search stays signed out, so it uses "at least N of the best five stats" instead of PoB's weighted search.
2. We loosen the search only until 20 listings match, then read up to 150 of them, not 20.
3. Two extra checks on top of theirs: life leech lost, and a trade-off verdict when damage or effective HP drops 1% or more.
4. A ring is judged only in the slot you ask about. Check item tries both.
5. Way of the Stonefist gloves are converted before judging.
6. Augments limited to one are left out when you already wear one.

The first version of this file listed differences and bugs in our early search. They are gone from the code: the build is always the right one before judging, the damage number follows the build, and Check item has the trade-off rule.

Still unconfirmed: trade listings may lose "Grants Skill" lines (sceptres, staves, wands).
