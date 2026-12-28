# PoE2 and build knowledge

What we learned while building Exilesmith. Game facts change with patches. "Measured" means calculated in Path of Building (PoB) on the owner's build.
Related notes: [upgrade-checker-how-it-works.md](upgrade-checker-how-it-works.md).

## Rules for every recommendation

- If nothing is better, say so. Never make up an upgrade.
- Never suggest retired or removed gems, items or passives (examples seen: Inexorable Critical, Overextend).
- **Lineage support gems:** never assume the player can get one. Suggest one only if it is already owned, or nothing else helps.
- More damage is not enough. The build must stay comfortable to play:
  - Don't suggest supports that add a cooldown or a condition before the skill can be used.
  - Don't suggest passive changes that make the player run out of mana. Calculate it: losing mana nodes is fine if recovery still covers spending.
- When respeccing, hand back leftover small nodes first (minor dead ends that add next to nothing, like Attack Area Damage and Area).
- Take the current gear and uniques into account. They can make conditions always true or open unusual builds.

## How Exilesmith calculates

Read from the code on 2026-12-27 (0.3.4). Change a number there and change it here in the same turn. PoB does the maths; these are the questions we ask it and how we judge the answers.

### The score (gear, passives, anointments)

- `score = 0.6 x damage % + 0.4 x effective HP %`, both against what you have now.
- Damage is one number, the same on both sides. Gear: Full DPS if the build uses it, else minion damage, else the main skill's combined DPS. Passives: the minion's combined DPS, else the main skill's.
- The main skill is the one the build names. If it is locked to another weapon set, that set is judged by its own skill: one only in this set first, then any skill that is not the basic attack, then the hardest hitter among those.
- Effective HP is PoB's `TotalEHP`: how much damage you can take under PoB's enemy settings.
- Poison, bleeding, ignite and other damage over time count in full, everywhere. PoB leaves them out of the combined DPS of about 100 skills it measures per use (Viper Strike, Guillotine); we add its own `TotalDotDPS` back. Measured: a poison Viper Strike read 0.38M, now 16.3M, and poe.ninja shows 16M.
- Rage: PoB counts none unless the build's settings give a number. When they don't, we count full Rage (30) only if something keeps feeding it: Eternal Rage, a Rage support on the main skill, or "Gain Rage on Melee Hit" on worn gear with a melee main skill, and no Rageforged on that skill. Shown under "assumed".
  - poe.ninja sets it for 47 of 77 top builds. Where it doesn't, its damage is without Rage (five of five matched), often because the Rage support sits on another skill. In the few cases where worn gear feeds it, we read about 30% higher than poe.ninja: that is meant. Measured: Flicker Strike 15.3M to 19.8M (poe.ninja 17M).

### Judging an item (`judge`, `src/find.js` and `pobverdict.js`)

The item is put on in PoB and everything is recalculated. Its text is never compared.

- Added to the score: 0.5 per point of fire, cold or lightning resistance gained up to the cap (and taken off for points lost), and 0.3 per point of movement speed. Going from no damage to some counts as +25%.
- 3 or more is an upgrade, 1 to 3 a small one, -1 or less a downgrade, the rest the same.
- These count as breaking something: a resistance dropping off its cap (or further below it), 5% less damage, 3 points less movement speed, less than 75% of the life leech, Spirit below zero, attributes too low for the gear. With one of these an item is never called an upgrade.
- An upgrade that still loses 1% or more damage or effective HP is called a trade-off.
- Chaos resistance only counts when it falls off its cap; with Chaos Inoculation never.
- Amulets are compared without their anointments. A ring is judged in its own slot. A jewel pasted on Check item is tried in every socket you have.

### Which stats to look for

- PoB adds each stat that can roll on the slot to a blank item, at a typical roll. `gain = (0.6 x damage ratio + 0.4 x effective HP ratio) x 1000`, less the blank item. Stats that gain nothing are dropped.
- Best gain first, but an elemental resistance you would be short of (under 75% without this item) comes before the rest. Equal gains go by the stat's id.
- A trade search asks for at least half a typical roll of the best five: 4 of 5, then 3, 2, 1, then 1 of the best 3, taking the strictest that finds 20 or more.
- If the worn item gives skill levels or attributes you need, a second search asks for those too. For a weapon it also asks for at least 95% of its DPS.
- A single search reads up to 150 listings, a sweep about 20 a slot.

### Rating worn gear (`rate`, `src/find.js`, and `weigh` on the page)

1. Take the 16 best stats for the slot, normal affixes only, each at the middle of the best tier your level has reached, a stat's two best tiers left out (PoB's modifier list, `src/obtainable.js`). Only what the item's own base can roll counts, by the base's tags.
   - Why: six top tiers on one item can't realistically be bought. With them, a 30 divine dagger rated Upgrade first (score 21, now 7), and boots were compared with body armour energy shield.
2. Swap or add one at a time, keep the best, look again, up to 6 times. At most 3 prefixes, 3 suffixes and 6 modifiers. A swap on a rare must not break anything. A unique is compared with a rare on the same base, filled from empty.
3. The score of the result is how much better the item could be. 12 or more: Upgrade first. 5: Worth upgrading. 2: Small gain. Less: Good already. Only the three worst can say Upgrade first.
4. A unique's score is cut by what a rare would lose, up to 90%: 40% for a granted skill plus up to 50% more by its share of your top damage, 15% per special effect, 7% if the passive tree also offers the effect, nothing if you already have it there.
5. With a granted skill it reads Keep under 12, Check trade-off from 12. With an effect found nowhere else, Check trade-off from 5.
6. For a rare: `has = worth of yours / worth of the better one`, both counted from the bare base. From 85% it reads Good already. From 70% it is never urgent: Small gain, or Room to improve when the score was 5 or more.
   - Measured on the level 90 Assassin: Honour Barb 76%, Glyph Song 86%. Level 38 Knight: rings 55% and 58%.
7. The ring is `has` where there is one, else `1000 / (10 + score)` percent full.

Gloves are not rated with Way of the Stonefist.

### Supports for damage skills (`bestSupports`, `engine/server.lua`)

- Every support that fits is tried in every socket, and in one empty one if there are fewer than five. Gains of 1% damage or more are kept, best three per socket.
- With no supports at all, the best pair is found one after the other, and named only if both add 1%.
- Left out: retired gems, ones that add a cooldown, a usage condition, Glory or Combo, the same support twice at any tier. A lineage gem is offered only if owned on another skill or if nothing else helps.
- Rageforged is offered only if Rage income pays for it: regeneration plus Rage gained per hit x hits a second must cover what it spends. PoB assumes it is always on. Minion Pact is never offered: PoB counts its bonus without the minion, and none of the top builds use it.
- Only damage counts here, not effective HP. Extra mana cost is shown.
- A triggered skill is compared per hit.
- Ancestral spirits: `damage x (1 + 2 x share of strikes that are boosted)`. For Ancestral Call the share is `1000 / (attacks per second x interval in ms)`, at most 1. It assumes both echoes hit the same target in full, so it is the most they can add.
- The Overview lists skills that deal damage with fewer than 2 supports.

### Supports for Spirit skills (`spiritSupports`, `engine/server.lua`)

In this order, sharing the free Spirit and never going over it:

1. Mana, if the main skill spends more a second than you get back. The cheapest support that closes the gap, else the biggest.
2. Life, if leech and regeneration give under 2% of life a second and life is larger than energy shield. Regeneration first, else life on kill.
3. The main skill and survival: score of 0.6 or more, losing no more than 1% of damage or effective HP.
4. The Spirit skill's own damage, 1% or more.

Two sockets on a skill with no supports, else one more, up to five. No lineage gems, no usage limits. If a mana or life support does not fit, the app says how much Spirit to free.

### Mana and life

- `mana back = regeneration + mana leech + mana flask that applies its effect constantly`. PoB does not read that flask line, so we add the flask's total divided by its duration.
- `mana spent = cost x uses per second`. For passives the speed stays at today's: attacking faster is a choice, not a mana problem.
- `life recovery = life leech and on hit + regeneration`.

### Passives (`treeAdvice`, `engine/server.lua`)

- A notable an item already gives you (an anointment) is never suggested: Path of Building lists it in `mainEnv.grantedPassives`, not as allocated. Taking it on the tree too adds nothing (measured: 0), though the small passives on the way still count.
- Suggest below level 75: the route is planned as a whole, because "best gain per point" alone never leaves the start and stays clumped.
  - Points: what the next 20 levels and their quests give, never past level 75, held between 20 and 30.
  - Every node in reach (the points above, less 2) is measured by itself.
  - Direction: judged by whole trees of up to 60 points, about level 90. One stays near (goals within 7). One more is made for each notable or keystone 12 or more points away: the walk there, paid for by dropping the weakest near picks. The best twelve are measured whole. The best trip wins unless it ends more than 8% behind the near tree.
  - Why whole trees: single values can't be added up. Six cold penetration notables look best one by one (sum 151 against 121), but penetration runs out, and that tree measured +190% damage against +299%.
  - The next points: the whole road there, then what pays best along it or beside today's tree.
  - Order: the best score per point first, counting a second goal within 4 points behind it. Measured again after every step.
  - A keystone is only a goal with a score of 0.5 or more, at most 1% less damage and 5% less effective HP, and no line PoB can't read. Keystones PoB measures as nothing are not suggested.
  - Further out: up to three goals more than 7 points from today's tree and within 20 of the finished route, score 3 or more, the best keystone first.
  - "By level N" counts one point a level plus quest points.
  - Measured on the level 38 Knight, 28 points: 42% on roads and about +120% damage. The older plan that filled near clusters gave about +145% in the same points with 21% on roads, so the trip costs damage now. By level 90 it measures about 5% behind staying near.
- The skill's own damage type decides (both ranges, not Respec's removals): a type is yours at a quarter of the hit or more. A notable that only names other types or their ailments (Flammability on a cold skill) is never suggested. One that names yours, or elemental, counts 10% more. "Gain as extra", damage taken, resistances, immunities and "+ to level of" skills don't count as naming a type (skill levels only count if they reach your skill, and then PoB measures them). Poison makes chaos yours, bleeding physical and ignite fire, once that ailment is a tenth of your damage, whatever the hit is.
  - Checked against 102 top builds: of the notables those players took, the rule turns away 58 of 2,668. None was worth more than 4% to its owner.
- What three top damage builds (levels 93 to 98: bleeding Arctic Cyclone Knight, Master at Arms, poison Deadeye) have in common: 35 to 49% of points on roads, 24 to 27 separate clusters, 4.5 to 5.5 points per notable, most clusters left after the notable, and one damage type throughout.
- Checked against real trees: 24 top builds, each cut back to its first 40 points and set to level 45, then planned. 75 of the 120 notables we picked are ones the player took. Weakest on companion builds (0 of 4).
- Suggest from level 75: every notable within 7 points, no keystones, ascendancy nodes or quest rewards. Score of 0.5 or more, ranked by score per point. The best is taken, then everything is measured again from there, to about 20 points or 8 steps. What your unspent points can reach comes first.
- Unspent points = level - 1 + quest points of the acts passed + extra points - points used.
- Respec hands back branches of up to 6 nodes and takes a notable within 7 points or a small node within 3. Loose small nodes that change nothing (under 0.5%) go first. It never hands back a line PoB cannot read, or a notable, leech or Rage node that measures as nothing.
- A swap is dropped if attributes fall short, mana gets worse while already short, or life recovery falls by more than a tenth. A build that loses more life than it regenerates has a recovery below zero; the tenth is measured from there (it used to reject every passive for such builds).
- Shown: two swaps with nothing lost (score 0.5 or more, at most 1% down on either side), two for damage (1% or more, at most 15% less effective HP), one for defence (2% or more, at most 10% less damage).
- "Why" takes one item, support, notable or assumption away at a time and measures again. Listed if the gain moves by 8% of itself and at least 0.5 points.

### Anointments (`src/anoint.js`)

- Every notable that can be anointed is added on its own and compared with the one you have now.
- Kept: score of 0.5 or more, at most 5% less damage and 15% less effective HP. The best five, always including the best for damage.
- Ones that move neither number but add charges, Rage, leech, regeneration, speed or Spirit are listed apart, without a score.

### Damage breakdown (Skills page)

- `DPS = average damage per use x uses per second`. `Average damage = average hit x hit chance`, averaged over both hands.
- Order: base, converted, gained as extra, increased, more, then crit and what the enemy takes.
- "What to add next" is the DPS gained from 10% more of one thing:
  - increased damage: `10 / (100 + increased you have for your biggest damage type)`
  - damage gained as extra: `10 / (100 + extra you have)`
  - speed: `10 / (100 + increased speed)`, left out for skills with a cooldown
  - crit chance: `(new chance - chance) x bonus / (1 + chance x bonus)`, chance capped at 100%
  - crit damage: `chance x bonus x 10 / (100 + increased crit damage) / (1 + chance x bonus)`
- Increased damage under 2.5% is marked Skip.

### Trade site pace (`src/find.js`)

- 1.5 s between requests, 15 a minute, 28 searches and listing reads in 5 minutes. The site refused the 31st in 5 minutes (2026-12-22). Other programs on the same connection use the same budget.
- When the site says stop, nothing is sent until its time is up. Answers are kept for 10 minutes.

### Our own judgement, not PoB's or the game's

The 0.6 and 0.4 split, all score limits, the unique discounts, the 2% life line, the 7 point reach, full damage from ancestral echoes, and a converted Stonefist roll keeping its place in the range.

## What makes worn gear good

- Compare with what the character's level can realistically get, not with the best rolls in the game.
- A unique counts for both its stats and what only it brings. A granted skill counts, utility ones included (Shadowstep boots, Shiversting's main skill). An effect the passive tree also offers (Unwavering Stance) counts for less. A unique worn only for its stats is rated like any other item.

## Gear that changes the build

- A unique belt on the owner's character keeps Execute III always active.
- A coin gives 50% increased damage to ancestrally boosted attacks.
- Martial Artist's Way of the Stonefist (ascendancy node) changes the equipped gloves' stats. PoB does not calculate this, so the app converts the gloves first (`src/stonefist.js`, table from poe2db in `web/stonefist.js`). A converted roll is placed at the same point of its new range; that is our assumption, not a documented rule. Support gems are not checked for it. Hollow Palm is a similar special case.

## The Knight's Squire

- Esteemed Mentor grants Summon Squire. The Squire wears its own gear: two weapons, helmet, body armour, gloves and boots.
- PoB 0.28.0 knows nothing of the Squire's gear, and a build code has no place for it, so those items are pasted by hand. PoB would rate the Squire's skill as yours, so the app shows no damage for it.
- Uniques there that help you too (read from PoB's item data, assuming you count as the Squire's ally; not checked in game): Leer Cast (50% increased damage, but the Squire deals 25% less), Lochtonial Caress (shares charges), The Hollow Mask (its Remnants also affect you), Corona of the Red Sun (you also get the life it leeches), The Fallen Formation (an aura of defence, regeneration or attack damage), The Brass Dome (part of its armour), The Coming Calamity (lower enemy elemental resistances).
- The items' attribute requirements are checked against the Squire, not you.
- The Squire is an ally in your Presence. PoB never works that out: it only reads "# of Nearby Allies" from the build's settings, so "while you have an Ally in your Presence" counted for nothing.
- The app now sets that to 1 for every calculation when Summon Squire is on, unless the build has its own number (`squireNear`, `src/find.js`). Measured on the level 38 Knight: Arctic Cyclone 2,814 to 3,326 DPS (+18%), and the respec that handed back the ally passives is no longer suggested.
- It assumes the Squire is alive and close. Other minions are not counted by themselves; set the number in Path of Building.

## Passive tree

- Some nodes only show or unlock once something else is active, for example the Oracle's The Unseen Path or Teachings of the Brotherhood. A node missing from the tree is not always a mistake.
- Since PoB 0.27.0 campaign quest rewards sit on the passive tree. They are not bought with points: never suggest them or hand them back.
- Weapon set points belong to one set. A node of the other set does not count for the skill being judged.

### How top players build their tree (102 builds: 21 by main skill, 3 per ascendancy; levels 90 to 100)

- 114 to 180 points on the tree, 27 to 65% of them on roads, most between 30 and 50%. Companion builds walk the most (54 to 65%).
- 14 to 30 clusters, 15 to 36 notables, 3.9 to 7.8 points per notable, most near 5. Clusters are left after the notable.
- Damage nodes outnumber defence nodes about 3 to 1 or more. Defence comes from gear, Chaos Inoculation or Evasion and Energy Shield nodes.
- One keystone or none is normal. Most taken: Withering Disintegration (23 of 102), Giant's Blood 18, Iron Reflexes 13, Mind Over Matter 12, Eldritch Battery and Chaos Inoculation 10 each.
- Notables found across many skills, each in 19 to 29 builds: Flow Like Water, Conservative Casting, Ruin, Pure Chaos, Killer Instinct, Mindful Awareness, Raw Power, Battle Trance, First Principle of the Hollow, Chakra of Impact, Subterfuge Mask, Crashing Wave.
- Small nodes most taken: Attack Damage, Chaos Damage, Attack Speed, Evasion and Energy Shield, Critical Damage.
- Anointments: Zarokh's Gift leads by far, then Killer Instinct, Bestial Rage, Cooked and Fervour.

### Their gear and supports

- Supports nearly everyone has somewhere: Magnified Area II, Prolonged Duration II, Cooldown Recovery II, Rapid Attacks II. On the main skill: Execute III, Close Combat II, Elemental Armament II, Swift Affliction II.
- Spirit goes to Eternal Rage, Berserk, Withering Presence, War Banner, Wind Dancer, Charge Regulation, Ghost Dance, or Blasphemy with curses.
- Uniques most worn, counted by copies: Heart of the Well 84 and Pale Sovereign's Demand 82 (jewels), Mageblood 62, Prism of Belief 48, Kalandra's Touch 42, Megalomaniac 41, Morior Invictus 40, Nascent Hope 42 with both charm places.
- Rare weapon: + levels of melee skills, attack speed, % physical, added damage; for casters more spell damage, cast speed, + spell levels.
- Rare amulet: Spirit, maximum quality, + skill levels. Rings: all resistances, rarity, flat added damage. Gloves: + melee levels, life, attack speed. Boots: movement speed first, then resistances and life. Jewels: critical damage bonus, attack speed.

## Mana

- The sums are under "Mana and life" above.
- Runes (augments) in gear can matter for mana, not only the flask and passives.

## Weapons and skill levels

- "+ to Level of all Melee Skills" counts from both daggers. Measured: about 5% damage per level.
- A higher skill level can lose to more crit chance, added damage and a better rune. Compare total damage, not one line.
- Price a rune swap before buying a new weapon. Measured: Fenumus' Rune of Agony on the current dagger gave +7.3%; the 2 divine dagger with the same rune line gave +15%.
- Rune lines PoB cannot read (for example Armour Break on ambushing hits) are not in any damage number.

## Skills and gems

- One skill cannot use the same support twice, at any tier. Up to 5 supports per skill.
- A skill comes with two support sockets; the others are opened later.
- Spirit skills reserve Spirit (examples: Wind Dancer 30, Grim Bargain 60, Withering Presence 30, Ghost Dance 30).
- Some supports on a Spirit skill help the whole character, whichever Spirit skill holds them. They cost Spirit too:
  - Clarity for mana, Vitality for life regeneration, Cannibalism for life on kill, Precision for accuracy (worth it when hit chance is under 100%).
  - Measured: a Blade of Night assassin with its Clarity taken off spends 293 mana a second and gets 78 back.
- Heralds deal their damage in a second part of the skill, apart from the buff. Elemental Penetration there gave +40.6% to a Herald's own damage (measured, level 38 Knight), but that is not main skill damage.
- Triggered skills (Storm Caster, Bloodstalker) may have no rate of their own in PoB; then only damage per hit can be compared.
- PoB does not count the extra hits of ancestral spirit echoes. The app adds them and marks the result as an estimate.
- Gem colour is its attribute: red Strength, green Dexterity, blue Intelligence.
- Gem cutting window weapon groups: Dagger & Trap, Quarterstaff, Occult, Elemental, Primal, Mace, Sword, Crossbow, Bow, Spear.

## What Path of Building can and cannot tell us

- It only measures what its engine reads. An effect it cannot read is unknown, not useless.
- Stats with exactly the same worth come back in random order, so ties need a fixed order of our own or the advice changes between runs.
- A minion or companion skill has its damage in the minion's own numbers, not yours. The Skills page shows those, for one minion. Measured on three Spirit Walkers: 5.93M, 4.59M and 1.64M, poe.ninja 5.9M, 4.6M and 1.6M.
- Our damage against poe.ninja on the last 25 builds: 19 within 5%, 22 within 10%. Off by more: a Fist of War build (next line), one Falling Thunder at 0.86 and one Crushing Earth at 1.16, cause not found.
- Fist of War III: PoB 0.28.0 already adds its boost (up to +60%, by how often it is ready). poe.ninja reads about that much higher again on the three builds we have (Guillotine 6.9M here, 10M there), as if it counted it twice. We keep PoB's number.
- Keep it current: 0.26.0 read 50k damage where poe.ninja showed 55k, because quest rewards had moved to the tree.
- One calculation takes about 5 ms, starting an engine about 3.5 s, loading a build 0.3 to 0.9 s, and an engine holds about 0.5 GB (measured). What costs time is repeated loading and waiting in line.

## Crafting (researched 2026-12-27, version 1.0)

Nothing in the app uses this yet. Sources: poe2db item pages, crafting guides and forum threads. We could not open the official 1.0 patch notes.

### Odds

- Chance of a modifier = its weight / the weight of everything that can still roll. One roll per family. A side that is full drops out, so filling junk suffixes makes the next roll a prefix.
- Magic items hold 1 prefix and 1 suffix, rare items 3 and 3. The item level decides which tiers can roll.
- The game files only say whether a modifier can roll (0 or 1). Real weights are measured by players (Krakenbul and the Prohibited Library, by recombining items) and shown on poe2db. They can be out of date after a patch.
- No measured weights on poe2db: claws, one-hand swords, flails, jewels, flasks, charms. About a third are missing on wands and staves. Other classes miss a few new modifiers. poe2db shows these as weight 1; never read that as "very rare".
- Greater and Perfect orbs have a lowest modifier level: 44 and 70 for Transmutation and Augmentation, 35 and 50 for Regal, Exalted and Chaos. A family whose best tier is lower can still roll its best tier (players and the forum agree).

### What each step does

- Transmutation: normal to magic, 1 modifier. Augmentation: fills the other side. Regal: magic to rare, adds 1. Alchemy: rare with 4.
- Exalted adds 1. Chaos removes 1 at random, then adds 1. Annulment removes 1 at random.
- Lesser, normal and Greater essences turn a magic item rare and add a known modifier. Perfect and corrupted essences work on a rare: they remove one modifier and add theirs.
- Omens steer the next orb: Sinistral is prefixes, Dextral is suffixes.
- Desecration (jawbone for weapons and quivers, rib for armour, collarbone for jewellery) adds one hidden modifier; you pick from three. One per item. Gnawed bones stop at item level 64, Ancient bones give level 40 and up. Omen of Abyssal Echoes rerolls the choices once.
- Fracturing locks one random modifier. It needs four that can be fractured; desecrated ones cannot.
- Forgemarks (new in 1.0): mark the modifiers you don't want on a rare, reforge once, and each becomes a random fractured one. Not possible once the item has a fractured modifier. Bloodvials do the same to one suffix from a special list of level 65 and up.
- Vaal goes last: nothing can be changed after it. Its odds are not published.

### Measured on a test dagger

Hexed Blade with lightning damage tier 2, fire tier 4, cold tier 3 and +3 melee levels, or better. Prices of 2026-12-27, 355 exalted to a divine.

- Buying: a finished Hexed Blade with the four starts at 50 divine (4 listed). Any dagger with the four starts at 9 divine (109 listed). Always compare the same base.
- Best plan by hand: a magic dagger with only +3 melee, Perfect Augmentation (15% lightning, 11% cold), Greater Essence of Flames, fill the suffixes, then one try for the last prefix.
- The last prefix, one try with an Ancient Jawbone and Omen of Abyssal Echoes: 18% for cold, 9% for lightning, 34% for fire. With a Greater Exalted Orb: 4.7%, 2.3% and 10%. Leave the easiest modifier for last when an essence cannot give the others.
- Average about 73 divine with starts at 280 exalted each, half under 52, one in ten over 165. It uses about 33 starts.
- A start costs about 450 exalted to make (1 in 323 with Greater Transmutation), or 60 exalted to several divine to buy. Only 40 were listed.
- Check that the bought magic dagger has an empty prefix. The 1 exalted ones have a useless one, which makes them worthless here.
- From blanks only, with every orb allowed: about 77 divine, but some 8,000 blanks. A plan must price every start at what it costs to get in that number.
- If the elemental weights are half of what we think, the cost is about three times as high; if double, about 40%.
- All six modifiers of the original: over 1,600 divine. Don't chase fillers.
- The solver and a simulation of real rolls agree within 10%.
- Dagger weights are shaky: a November 2026 copy of the poe2db weights had none for daggers, and most now equal those of spears.

Not known: how many of the three desecration choices are ordinary modifiers (we counted two; with three the plan averages about 52 divine), and what Forgemarks do to the odds. Resale of failed daggers is not counted.

## Getting characters from the game

- The official API needs an app registered with Grinding Gear Games. On 2026-12-27 their docs say they cannot process new applications.
- Each registered app is one product and credentials are not shared, so Path of Building's sign-in is not ours to use.
- Until then a character comes in as a Path of Building code. Reading the builds saved in Path of Building's own folder is allowed and would save the pasting; not built.

## The owner's builds (snapshot, December 2026)

- Knight, level 38: Arctic Cyclone from Shiversting, with a Squire and two Heralds. The newer character, used for testing.
- Assassin, first noted at level 82 (88 on 2026-12-27), league Conquerors of Wraeclast. Dual daggers: Armageddon Barb and Entropy Bane.
- The assassin's main skill is Blade of Night (48,957 DPS at level 82, about 130,000 at 88), then Shadow Assault. Effective HP went from 3,571 to about 6,500.

## Still to learn before "Generate a build"

- Which other active skills, Spirit skills and utility skills support each playstyle. Research real builds; don't guess.
- What counts as mid-tier gear at level 70 for each slot.
