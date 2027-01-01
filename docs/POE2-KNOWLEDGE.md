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

Read from the code on 2026-12-27 (0.3.4), kept up to date since. Change a number there and change it here in the same turn. PoB does the maths; these are the questions we ask it and how we judge the answers.

### The score (gear, passives, anointments)

- `score = 0.6 x damage % + 0.4 x effective HP %`, both against what you have now.
- Damage is one number, the same on both sides. Gear: Full DPS if the build uses it, else minion damage, else the main skill's combined DPS. Passives: the minion's combined DPS, else the main skill's.
- The main skill is the one the build names. If it is locked to another weapon set, that set is judged by its own skill: one only in this set first, then any skill that is not the basic attack, then the hardest hitter among those.
- Effective HP is PoB's `TotalEHP`: how much damage you can take under PoB's enemy settings.
- Poison, bleeding, ignite and other damage over time count in full, everywhere. PoB leaves them out of the combined DPS of about 100 skills it measures per use (Viper Strike, Guillotine); we add its own `TotalDotDPS` back. Measured: a poison Viper Strike read 0.38M, now 16.3M, and poe.ninja shows 16M.
- The fight is the one poe.ninja assumes, because its numbers are the standard. Its exports hold those settings; any other build gets them from the engine (cmd `fight`), except where the player set something. Read from the 102 top builds:
  - Always: crit recently; enemy bleeding, chilled and ignited; one nearby enemy that counts as rare or unique; nothing gained on block in the effective HP.
  - Hit recently: evade chance under about 50% (102 of 102). At 50% or more, Wind Dancer has 3 stacks instead (25 of 25 with the gem).
  - Power, frenzy and endurance charges at maximum: Charge Profusion (45 of the 47 to 53 builds that have them) or a "Gain a random Charge" line. Frenzy alone: Sniper's Mark, Charged Mark, Combat Frenzy. Power alone: Power Siphon. Two builds have endurance charges for no reason found.
  - 30 Rage, whatever the maximum: Eternal Rage or Raging Cry; or passives or gear that give Rage on hit or every second with no further condition, together with Berserk or extra maximum Rage (102 of 102). "If you've spent a Frenzy Charge Recently" or "when your Hit Ignites" is no source to poe.ninja. A Rage support alone does not count.
  - 10 Withered: Withering Presence or Withering Touch (43 of 43). War Banner planted with 50 Valour (31 of 31); banners held up by Enduring Legacy do not count, nor do the other banners. Seen later (2026-12-29, not yet in the code): 2 exports with War Banner only on Enduring Legacy but their own Dread Banner gem are planted, 4 with no banner gem of their own are not, so any banner gem of one's own seems to plant it.
  - Exposure: Potent Exposure for all three, else the support of that element. Lifetap: the Blood Magic support. Arcane Surge, Impale: their supports. Warcry used: Infernal Cry or Ancestral Cry.
  - Low life when the build reserves its way there. Moving: not settled, closest is a stat that works "while moving"; it changed no number on the 102.

### What top builds like yours take (`engine/peers.lua`, `alike` and `share` in `engine/server.lua`)

- Data: 102 top builds from poe.ninja (21 by main skill, 3 per ascendancy), without player names: main skill, damage types, weapon, notables, anointments, supports, Spirit skills, uniques per slot and the modifiers of their rares. Rebuilt with `node tools/build-peers.js <folder of build files>`.
- Alike: the same kind (attack, spell, minion), then weight = 2 x shared damage types + 4 for the same skill + 2 for the same weapon + 1 each for damage over time and class. At least 4 to count, the top ten are used. Fewer than 4 alike: keystones are not held back.
- It steers, it never decides alone: a measured gain counts for up to half more, by the share of alike builds that take it. The gain shown is always the measured one. This holds for passives, anointments, supports and Spirit supports.
- Offered without a measured gain, because PoB shows no number for them: supports that leave the damage unchanged (under 0.5%) in an empty socket and are used by 40% or more (at least 3) of the players of that skill ("Also worth a socket"), and Spirit skills run by 30% or more (at least 3) of the alike builds that fit the free Spirit.
- Gear searches: a stat on most of their rares for the slot moves up the list, counted from 3 rares; movement speed and Spirit are added when half have them. Up to two uniques that at least two of them wear are searched by name too, the five cheapest of each, and judged like any other item. That costs up to four more requests to the trade site.

### Judging an item (`judge`, `src/find.js` and `pobverdict.js`)

The item is put on in PoB and everything is recalculated. Its text is never compared.

- Added to the score: 0.5 per point of fire, cold or lightning resistance gained up to the cap (and taken off for points lost), and 0.3 per point of movement speed. Going from no damage to some counts as +25%.
- 3 or more is an upgrade, 1 to 3 a small one, -1 or less a downgrade, the rest the same.
- These count as breaking something: a resistance dropping off its cap (or further below it), 5% less damage, 3 points less movement speed, less than 75% of the life leech, Spirit below zero, attributes too low for the gear. With one of these an item is never called an upgrade.
- An upgrade that still loses 1% or more damage or effective HP is called a trade-off. One that loses more than 15% of either, or more than 20 of a resistance you need, is hidden until you ask (our own limits).
- Chaos resistance only counts when it falls off its cap; with Chaos Inoculation never.
- Amulets are compared without their anointments. A ring is judged in its own slot. A jewel pasted on Check item is tried in every socket you have.

### Which stats to look for

- PoB adds each stat that can roll on the slot to a blank item, at a typical roll. `gain = (0.6 x damage ratio + 0.4 x effective HP ratio) x 1000`, less the blank item. Stats that gain nothing are dropped.
- Best gain first, but an elemental resistance you would be short of (under 75% without this item) comes before the rest. Equal gains go by the stat's id.
- A trade search asks for at least half a typical roll of the best five: 4 of 5, then 3, 2, 1, then 1 of the best 3, taking the strictest that finds 20 or more.
- If the worn item gives skill levels or attributes you need, a second search asks for those too. For a weapon it also asks for at least 95% of its DPS.
- A single search reads up to 50 listings (150 until 0.3.5), a sweep about 20 a slot. With more than 100 matches it reads both price ends, a weapon its strongest first: the site sorts by DPS itself (`sort: { dps: 'desc' }`, checked live 2027-01-02), so that takes one search.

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

- Every support that fits is tried once on top of the ones the skill has. Only those that change something there are tried in place of each worn support too: of about 229 that fit, some 60 do. Gains of 1% damage or more are kept, best three per socket.
- A support that brings a skill of its own (Eonyr's Thunder, Volatile Shades: an explosion) is always tried in every place: it can do nothing on top and 70% in place of another. So is a lineage one: Uhtred's supports ask for an exact number of others.
- With no supports at all, the best pair is found one after the other, and named only if both add 1%.
- Left out: retired gems, ones that add a cooldown, a usage condition, Glory or Combo, the same support twice at any tier. A lineage gem is offered only if owned on another skill or if nothing else helps.
- Rageforged is offered only if Rage income pays for it: regeneration plus Rage gained per hit x hits a second must cover what it spends. PoB assumes it is always on. Minion Pact is never offered: PoB counts its bonus without the minion, and none of the top builds use it.
- Only damage counts here, not effective HP. Extra mana cost is shown.
- A triggered skill is compared per hit.
- Ancestral spirits: `damage x (1 + 2 x share of strikes that are boosted)`. For Ancestral Call the share is `1000 / (attacks per second x interval in ms)`, at most 1. It assumes both echoes hit the same target in full, so it is the most they can add.
- The Overview lists skills that deal damage with fewer than 2 supports.

### Supports for Spirit skills (`spiritSupports`, `engine/server.lua`)

In this order, sharing the free Spirit and never going over it. New Spirit skills are suggested only from what these leave:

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
  - Why whole trees: single values can't be added up. Six cold penetration notables look best one by one (sum 151 against 121), but penetration runs out, and that tree measured +190% damage against +299%. It runs out because PoB stops penetration at 0% resistance (`calcPenResist` in CalcOffence.lua; only a `PenetrationMinimum` mod lets it go lower).
  - The next points: the whole road there, then what pays best along it or beside today's tree.
  - Order: the best score per point first, counting a second goal within 4 points behind it. Measured again after every step.
  - A keystone is only a goal with a score of 0.5 or more, at most 1% less damage and 5% less effective HP, and no line PoB can't read. Keystones PoB measures as nothing are not suggested.
  - A keystone needs two alike top builds that take it. Points that serve only one goal are held to 7 for a keystone and 15 for a notable: in the 102 top trees a keystone costs 1 such point in the middle, 2 or fewer in 90%, never more than 7; a notable 3, 6 and 15.
  - Mind Over Matter also needs unreserved mana of 60% of life and 2.5% of mana regained a second with it taken.
  - Nodes are gone through by id and gains rounded to six places. Before, equal choices fell in memory order and the same build got a different plan from one run to the next.
  - Further out: up to three goals more than 7 points from today's tree and within 20 of the finished route, score 3 or more, the best keystone first.
  - "By level N" counts one point a level plus quest points.
  - Measured on the level 38 Knight, 28 points: 42% on roads and about +120% damage. The older plan that filled near clusters gave about +145% in the same points with 21% on roads, so the trip costs damage now. By level 90 it measures about 5% behind staying near.
- The skill's own damage type decides (both ranges, not Respec's removals): a type is yours at a quarter of the hit or more. A notable that only names other types or their ailments (Flammability on a cold skill) is never suggested. One that names yours, or elemental, counts 10% more. "Gain as extra", damage taken, resistances, immunities and "+ to level of" skills don't count as naming a type (skill levels only count if they reach your skill, and then PoB measures them). Poison makes chaos yours, bleeding physical and ignite fire, once that ailment is a tenth of your damage, whatever the hit is.
  - Checked against 102 top builds: of the notables those players took, the rule turns away 58 of 2,668. None was worth more than 4% to its owner.
- A passive whose every line is for weapons the main skill can't be used with is never measured or suggested (anointments too). It goes by the skill's own weapon list (`weaponTypes`), not by what is equipped: Hollow Palm and Facebreaker use a weapon's skills with empty hands.
- What three top damage builds (levels 93 to 98: bleeding Arctic Cyclone Knight, Master at Arms, poison Deadeye) have in common: 35 to 49% of points on roads, 24 to 27 separate clusters, 4.5 to 5.5 points per notable, most clusters left after the notable, and one damage type throughout.
- Checked against real trees, corrected: 17 top builds cut back to 40 points that really connect to the class start, each left out of its own data, then planned. 58 to 60% of the notables we pick are ones the player took, whether habits count for nothing, half (as now) or six times that. Habits do move the plan toward damage (middle +112% instead of +82%) and away from effective HP (+54% instead of +78%). Earlier figures (75 of 120, 104 of 193 against 97 of 185) came from a broken cut whose 40 points were scattered over the tree in nearly every build: don't use them.
- Suggest from level 75: every notable within 7 points, no keystones, ascendancy nodes or quest rewards. Score of 0.5 or more, ranked by score per point. The best is taken, then measured again from there, to about 20 points or 8 steps. Ones that changed nothing at their last try (171 of 229 on the Knight) are not tried again. One with a small gain is: it can be worth up to 8 times as much after another pick. What your unspent points can reach comes first.
- Unspent points = level - 1 + quest points of the acts passed + extra points - points used.
- Respec hands back branches of up to 6 nodes and takes a notable within 7 points or a small node within 3. Loose small nodes that change nothing (under 0.5%) go first. It never hands back a line PoB cannot read, or a notable, leech or Rage node that measures as nothing.
- A swap is dropped if attributes fall short, mana gets worse while already short, or life recovery falls by more than a tenth. A build that loses more life than it regenerates has a recovery below zero; the tenth is measured from there (it used to reject every passive for such builds).
- Shown: two swaps with nothing lost (score 0.5 or more, at most 1% down on either side), two for damage (1% or more, at most 15% less effective HP), one for defence (2% or more, at most 10% less damage).
- "Why" takes one item, support, notable or assumption away at a time and measures again. Listed if the gain moves by 8% of itself and at least 0.5 points.

### Anointments (`src/anoint.js`)

- Zarokh's Gift is a jewel socket, not a notable. The socket and its jewel are measured like any other anointment you give up: 12.2% damage on knight-036, more than anything offered instead. 15 of the 104 study builds have it on the amulet.
- An anointment for a damage type the main skill does not deal is not offered, and one that puts mana before life needs the same mana as Mind Over Matter (pool worth 60% of life, 2.5% back a second).
- 36 of 102 top builds hold an anointment that measures nothing. The page then says it can't be measured, never that it is worthless.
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

- 1.5 s between requests, 15 a minute, 20 requests of any kind in 15 minutes. Other programs on the same connection use the same budget.
- The site also refuses by a rule its headers don't show: a 429, "Rate limit exceeded", a wait of 600 seconds, no limits to read. Its exact form is not known. Seven refusals in 607 logged requests (22 to 28 December 2026) each came with 28 to 32 requests of any kind in the last 15 minutes, 26 to 28 of them in the last 5; up to 32 in 15 minutes also went through at times. Ruled out by live tests: 28 requests in 330 seconds, and 28 in 15 minutes, as a safe pace.
- PoB's stat search asks for non-unique items only (`rarity: nonunique`). A search for a unique by name with that filter still on always finds nothing.
- The site's stat list is kept a day on disk (`trade-stats.json`), so a restart costs no request and gear is rated during a block. Asking for it never waits for room in the 15 minutes, but it counts.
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

### Uniques that change other gear (all 507 sorted, 39 tried in builds, 2026-12-28)

- Two uniques block a slot: The Bringer of Rain ("Can't use Body Armour") and Thief's Torment ("Can't use other Rings"). PoB drops the blocked item's stats but keeps the skills it grants.
- PoB calculates a two-hander with an off-hand the game would not allow, without complaint. Taking off what allows it (The Bringer of Rain, Treefingers, gloves with Giant's Blood) must empty a hand: one test build loses over half its damage.
- "Only Soul Cores can be Socketed" (Atziri's Splendour) and "Only Runes can be Socketed" (Runeseeker's Call) only filter PoB's pick list. The calculation counts any augment.
- Augments can count as another kind of gear: The Bringer of Rain as a body armour, Darkness Enthroned as the kind its variant names, Atziri's Splendour's soul cores as a body armour's and a helmet's.
- From Nothing and Controlled Metamorphosis hold up passives with no path. PoB's quick comparison keeps those passives when the jewel goes, unless told to remove them.
- An extra copy of a limited jewel counts for nothing.
- PoB disables Raise Shield under "Cannot use Shield Skills", but leaves Infernal Cry on under "Cannot use Warcries".
- Strugglescream holds 4 anointments; an ordinary amulet holds 1.
- PoB's `CharmLimit` follows the gear, but charms above it are not removed.
- PoB does not read 395 lines on 231 uniques, and only part of 106 lines on 90.
- How the app handles these (`blockedBy`, `takesOff`, `emptied` in src/find.js): a blocked slot is not rated or searched, and every comparison is made with whatever comes off taken off. Measured: gloves without Giant's Blood on oracle-048 -63% damage, The Bringer of Rain on the Knight -9.6%, a rare jewel for Controlled Metamorphosis on first-12 -23.5%.
- Strugglescream gives one anointment away and keeps the rest in comparisons; the first one listed is the one that moves, not the best.
- Defence runes are left out for Darkness Enthroned: a belt has no armour to increase, but PoB raises all of yours.
- Not settled: whether The Coming Calamity's Heralds reserve Spirit, and whether Kalandra's Touch can copy a unique ring in the game.

## The Knight's Squire

- Esteemed Mentor grants Summon Squire. The Squire wears its own gear: two weapons, helmet, body armour, gloves and boots.
- PoB 0.28.0 knows nothing of the Squire's gear, and a build code has no place for it, so those items are pasted by hand. PoB would rate the Squire's skill as yours, so the app shows no damage for it.
- Squire support is being written for PoB (read 2027-01-02, not tried): [pull request 3009](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/pull/3009) gives him his own item set, skills and damage. Open, not in 0.28.1. Even there, "Allies/Enemies in your Presence" lines on his items do not reach the player ([issue 3063](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/issues/3063)); until then they only count as Custom Modifiers.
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
- Mind Over Matter's 12: six Archmage mana casters (mana 4,200 to 5,300, mostly with Eldritch Battery), three Spirit Walker companion builds, a Radiance Shaman, a Crushing Earth Blood Mage and a Thunderous Impact Acolyte with Chaos Inoculation. All regain 2.6% of their mana a second or more with it, and 11 have mana worth 60% of life or more. A melee build that refills slowly gets nothing from it.
  - Why it is wrong for the owner's Knight at level 59, though PoB shows +64% effective HP: it halves mana regeneration (28 to 13.9 a second, 2.0% of the pool), costs 20 points that serve nothing else, and none of the 8 most similar top builds take it. The pool itself is large enough (694 against 1,069 life). Effective HP alone does not show that the mana runs dry.
  - The same 20 points, measured there: Mind Over Matter +64% effective HP and 57 to 64% bigger hits survived, while the mana lasts; six defensive notables within 7 points of each other (19 points) +41% effective HP, mostly armour and evasion, with hits survived up only 0 to 9%, fire 27%; damage notables nearby +71% damage.
  - His main skill (Arctic Cyclone from Shiversting) costs no mana, so it keeps working at zero. Engage (60), Bloodied Blade (45) and Cyclone (43 a second) do not: regeneration would pay for an Engage every 4.2 seconds instead of 2.1, and an emptied pool takes 49 seconds to refill instead of 24. The mana flask is not counted.
- Notables found across many skills, each in 19 to 29 builds: Flow Like Water, Conservative Casting, Ruin, Pure Chaos, Killer Instinct, Mindful Awareness, Raw Power, Battle Trance, First Principle of the Hollow, Chakra of Impact, Subterfuge Mask, Crashing Wave.
- Small nodes most taken: Attack Damage, Chaos Damage, Attack Speed, Evasion and Energy Shield, Critical Damage.
- Anointments: Zarokh's Gift leads by far, then Killer Instinct, Bestial Rage, Cooked and Fervour.

### Their gear and supports

- Supports nearly everyone has somewhere: Magnified Area II, Prolonged Duration II, Cooldown Recovery II, Rapid Attacks II. On the main skill: Execute III, Close Combat II, Elemental Armament II, Swift Affliction II.
- Spirit goes to Eternal Rage, Berserk, Withering Presence, War Banner, Wind Dancer, Charge Regulation, Ghost Dance, or Blasphemy with curses.
- Uniques most worn, counted by copies: Heart of the Well 84 and Pale Sovereign's Demand 82 (jewels), Mageblood 62, Prism of Belief 48, Kalandra's Touch 42, Megalomaniac 41, Morior Invictus 40, Nascent Hope 42 with both charm places.
- Rare weapon: + levels of melee skills, attack speed, % physical, added damage; for casters more spell damage, cast speed, + spell levels.
- Rare amulet: Spirit, maximum quality, + skill levels. Rings: all resistances, rarity, flat added damage. Gloves: + melee levels, life, attack speed. Boots: movement speed first, then resistances and life. Jewels: critical damage bonus, attack speed.

### By kind and damage type (counted from `engine/peers.lua`, 2026-12-28)

- A build's weapon is the one in the weapon set its main skill is used with. Until 2027-01-02 it was the one in hand: 7 Spiral Volley builds counted as sword builds and a Hammer of the Gods as a wand one.

68 attack builds, 31 spell, 3 minion; 26 deal most of their damage over time. The number is how many builds take it. The builds were picked for variety (3 per ascendancy), so this shows habits, not how popular something is.

| Main damage | Builds | Notables | Supports on the main skill |
|---|---|---|---|
| Physical | 30 | Intense Dose 17, Wasting 16, Fast Acting Toxins 13, Frenetic 10, Honed Blade 10 (many are poison builds) | Rageforged 19, Deadly Poison 11, Tacati's Ire 11, Swift Affliction 10, Heft 9 |
| Cold | 15 | Harness the Elements 9, Frenetic 7, Lunaris' Despair 6, Blurred Motion 6 | Elemental Armament 11, Rageforged 9, Close Combat 9, Execute 7, Embitter 5 |
| Lightning | 24 | Battle Trance 10, Last Stand 9, Thrill of Battle 9, Frantic Fighter 9, Mass Hysteria 8 | Execute 15, Elemental Armament 14, Vorana's Siege 8, Close Combat 6 |
| Fire | 7 | Molten Being 4, Searing Heat 3, Molten Carapace 3, Flamekeeper 3 | Swift Affliction 4, Ignite 3, Dialla's Desire 3, Elemental Armament 3 |
| Chaos | 25 | Pure Chaos 23, Withering Disintegration 23, Wither Away 18, Invocated Efficiency 14, Patient Barrier 14 | Overabundance 15, Spell Cascade 14, Doedre's Undoing 14, Imminent Doom 11, Execute 10 |
| Over time (any type) | 26 | Wasting 18, Intense Dose 17, Fast Acting Toxins 15, Building Toxins 12, Low Tolerance 12 | Swift Affliction 17, Rageforged 12, Deadly Poison 12, Tacati's Ire 11 |

- By the damage that lands on the enemy, poison as chaos and bleeding as physical (2026-12-31): Chaos 36, Lightning 24, Physical 19, Cold 13, Fire 10. The table above counts poison builds as physical, hence its 30. Eviscerate is the most common main skill (25): 10 mostly physical, 9 cold, 6 chaos through poison.
- Attack builds share: Flow Like Water 25, Killer Instinct 25, Battle Trance 23, Frenetic 23, First Principle of the Hollow 22, Mindful Awareness 22, Chakra of Impact 22. Main supports: Rageforged 39, Close Combat 31, Elemental Armament 30, Execute 27, Heightened Charges 19.
- Spell builds share: Raw Power 23, Ruin 22, Potent Incantation 19, Critical Overload 19, Invocated Efficiency 18, Practiced Signs 18. Main supports: Overabundance 16, Spell Cascade 15, Doedre's Undoing 15, Concentrated Area 12.
- Spirit and buffs, attack: Berserk 38, War Banner 32, Eternal Rage 31, Charge Regulation 28, Wind Dancer 23, Ghost Dance 22, Herald of Ash 19. Spell: Blasphemy 21, Withering Presence 19, Mana Remnants 18, Archmage 11, with Sigil of Power 22 as the usual ground buff.
- Anointments, attack: Zarokh's Gift 8, Killer Instinct 8, Bestial Rage 7, Greatsword 6, Fervour 5. Spell: Zarokh's Gift 7, Cooked 6, Honed Blade 4, Spaghettification 4.

### What they wear, slot by slot

| Slot | Attack builds (68) | Spell builds (31) |
|---|---|---|
| Weapon | Greentusk 11, Agnar 4, The Flame of Hope 4. 37 rares: melee levels 25, attack speed 23, % physical 21, accuracy 18 | Runeseeker's Call 4. 27 rares: % more spell damage 27, cast speed 20, mana 15, spell crit 15, spell levels 14 |
| Helmet | Constricting Command 21. 33 rares: energy shield 27, cold resistance 22, life 18 | The Vertex 14. 13 rares: energy shield 12, crit chance 9 |
| Body armour | Morior Invictus 32, Pragmatism 5 | Atziri's Splendour 5, Morior Invictus 5. 18 rares: energy shield 16, resistances |
| Gloves | Plaguefinger 10, Treefingers 4. 46 rares: melee levels 39, life 23, added lightning 18 | Doedre's Tenure 4, Blueflame Bracers 3. 20 rares: energy shield 12, crit chance 10 |
| Boots | Thunderstep 11. 53 rares: movement speed 52, resistances, life 25 | Windscream 11. 17 rares: movement speed 16, energy shield 10 |
| Belt | Mageblood 40, Coward's Legacy 8, Ryslatha's Coil 5 | Mageblood 22 |
| Amulet | Surefooted Sigil 5. 56 rares: Spirit 44, melee levels 40, quality 31 | Fireflower 3. 28 rares: spell levels 28, quality 28, spell damage 21, Spirit 21 |
| Rings | Kalandra's Touch 23, Grip of Kulemak 5. 63 builds with rares: added lightning 44, all resistances 38, added cold or fire 34 each | Kalandra's Touch 15. 29 builds with rares: cast speed 18, all resistances 17, spell damage 16, mana 16 |

- These are level 90 to 100 characters with a lot of currency. A unique most of them wear can still lose at your level: on the level 59 Knight the five cheapest Constricting Commands scored -9.2 to 4.4, while the best rare helmet scored 27.4 (6 divine).
- Supports with a real effect nearly always show a damage number. Tried on the main skill of ten top builds, only one (a curse support) was both used by many and without a number. Those without are mostly for area, duration and mana on utility skills.

## Mana

- The sums are under "Mana and life" above.
- Runes (augments) in gear can matter for mana, not only the flask and passives.

## Weapons and skill levels

- "+ to Level of all Melee Skills" counts from both daggers. Measured: about 5% damage per level.
- A higher skill level can lose to more crit chance, added damage and a better rune. Compare total damage, not one line.
- A listing is judged with the seller's rune, which hides its real worth: with the buyer's best rune 6 daggers for our Assassin rose 3 to 10 points and the first place changed; 28 swords for our Knight rose 6.9 in the middle. Being worked on, not in the app.
- Rune picks must be checked as a set: three pieces can each offer the same fire resistance rune, and after the first the others add nothing. The finder's `runeApply` loses a skill the item grants (Shiversting) and shows a false loss; the app does not use it.
- Enduring Legacy (The Fallen Formation) applies its socketed banners' auras all the time without placing them, but PoB only counts a banner, and Inspiring Leader (banners also grant +25% elemental resistances), when its setting "Is Banner Planted?" is on. Our level 59 Knight had it off: Arctic Cyclone 13.7k instead of 16.4k (+20%), effective HP 2,491 instead of 2,725, fire resistance 61% instead of 76% (PoB counts 22 of the 25; reason not checked), movement speed 115% instead of 128%. Not handled in the app yet.
- Any skill an item gives is lost with it, and PoB's quick item comparison still counts it. The app now judges every replacement in the build without that skill (Upgrade search, gear rating of uniques, Check an item): a buff's loss shows in the numbers, a lost main skill is replaced by the strongest one left, and a lost second skill cuts the gain by 40% plus up to 50% by its share of the top damage. Knight, banners counted: without Shiversting the best left is Fangs of Agnar (16.4k to 9.7k before the new sword's own stats); without The Fallen Formation (Enduring Legacy) damage -16.7%, fire resistance 76% to 60%, movement speed -12.5 points. A swap that costs the main skill always reads Trade-off at best. Not counted: moving the lost skill's supports to the next skill, and skills the new item brings.
- Rune advice (src/runes.js): every augment the level can use is measured in the worn item, and picks are checked together. Knight: Agnar takes Farrul's Rune of the Hunt + Thane Myrk's Rune of Summer (+21.4% damage), Shiversting takes Lady Hestra's Rune of Winter + Jiquani's Soul Core of Severing (+13%), all four +36.9%. Summer needs ignited enemies, Winter chilled ones: without Summer +25%. Assassin: Honour Barb takes Farrul's Rune of the Hunt (+6.7%).
- An augment that gives Rage on hit (Boar Idol) is never swapped out: PoB reads Rage from its settings, so it shows no loss, while without that Rage the Knight does 23% less.
- "Limited to: 1" is counted per group, not per name: the Gazes (Amanamu's, Kurgal's, Tecrod's, Ulaman's) and the other `AncientAugment` ones share one limit. PoB's `limitId` names the group.
- Never advised: Amanamu's Gaze in boots (PoB cannot read "Other Modifiers to Movement Speed except for Sprinting do not apply", so it counts only the bonus) and any augment with a Runic Ward line. In PoB 0.28.0, 197 ward took one build from 14,826 to 178,346 effective HP while every maximum hit went down.
- PoB picks an augment's line by the base's exact type (staff, quarterstaff, crossbow, shield), then by broad kind: weapon, armour, or caster for wands, staves and sceptres. A shield or focus takes the armour line.
- PoB rebuilds rune lines itself from "Sockets:" and "Rune: <name>" lines. `<ModRange id>` counts every modifier line, rune lines included, so changing runes shifts saved rolls unless they are written into the lines.
- A trade listing names what each socket holds: `item.sockets` has one entry per socket, `item.socketedItems[].typeLine` the augment and `.socket` its place. An entry without a place is not in a rune socket. An augment that allows one more modifier (Astrid's Creativity) is never swapped out, since the modifier would go with it.
- A trade listing names the skills it gives in `item.grantedSkills`, not in its modifiers. `withGrants` writes them as "Grants Skill" lines, or every listing would look as if it lost the skill.
- Giant's Blood on worn gear (9 of 102 top builds, on gloves; also The Bringer of Rain): PoB decides who may hold two two-handers before it reads gear, so trying either weapon emptied the other hand. `bigHands` says it in the settings too.
- PoB's saved rolls (`<ModRange>`) are numbered by line. Any line taken out of an item must take those tags with it, or each roll lands on the next modifier.
- Many Spirit skills cost less Spirit as they level (Skeletal Warriors: 60 at level 1, 20 at level 20), so the cost is read at the level the character can use.
- The finder's `runeApply` loses a skill the item gives. Do not use it on such an item.
- Augments in PoB's list: 319, of which 226 are "Limited to: 1" and 91 are bound to their socket.
- Tried on the 102 top builds and dropped, no better than today: other weights for the passive planner, anoints, supports and Spirit skills.
- A plain two-stat rare Emerald (damage against Rare and Unique enemies, plus attack speed or critical damage) beats the weakest jewel on both our builds by 3 to 4% damage. Not in the app yet.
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
- Lua walks a table keyed by objects (tree nodes) in memory order, new every run, and adding the same modifiers in another order changes the last digits. Sort by id and round before comparing. A test of old against new that skips this measures luck too. A cut-back tree must also be checked for being connected to the class start; ours was not.
- Stats with exactly the same worth come back in random order, so ties need a fixed order of our own or the advice changes between runs. Supports and anointments now go by name.
- A minion or companion skill has its damage in the minion's own numbers, not yours. The Skills page shows those, for one minion. Measured on three Spirit Walkers: 5.93M, 4.59M and 1.64M, poe.ninja 5.9M, 4.6M and 1.6M.
- Our numbers against the ones in poe.ninja's own exports, 2026-12-28, all 102 builds: damage within 5% on all 99 without a companion, effective HP on all 102. Measure again with `node tools/check-ninja.js <folder of exports>` after any change to the calculation.
  - poe.ninja shows the larger of hit damage and damage over time, not the sum (96 of 99 exports). So does our headline. Advice still weighs both together.
  - The list on its site shows another skill than the export's main one for chronomancer-016 (Detonate Dead) and disciple-of-varashta-022 (Comet); our number for that skill matches. infernalist-029 is listed with 8.2M, its damage per hit, where its own export says 5.93M per second.
  - PoB 0.28.0 never gave quarterstaves the damage of Charged Staff (-10% to -22% on four builds). 0.28.1 fixes it, and poe.ninja already has that. Bundled since 0.4.0.
  - PoB numbers skill groups anew when it drops one an item no longer gives (3 of 102 builds). `inFile` holds the number in the build file; use that when writing the file, `group` when asking the engine.
  - A fourth fault, found last: PoB's first calculation of a build used skills the previous build left in its cache. Curse triggers (Witchtoads, Imminent Doom) then read the other build's limit and lost a third of their damage: 11 of 88 loads, always the same ones for the same order. After the fix 0 of 108. Any skill that leans on another skill could be hit, so a number that depends on which build was open before points here.
  - poe.ninja lists a skill PoB rates by the use with the damage of one use. All 9 such builds of the 102 fit.
  - Three faults in PoB kept builds off, mended by `src/patch-pob.js` (the app runs it at every start, since setup may take the player's own newer PoB; run it by hand after bundling a new one). Heightened Charges and a gem's own charge bonus reached the other lines of a skill on some starts only, so gemling-legionnaire-026 had one of four totals at random. With part of life loss prevented, Runic Ward made a build at 1 life outlive dozens of hits (first-11: 199,565 effective HP, now 12,885, poe.ninja 12,738). The third is Fist of War, below.
- A skill can have several damaging parts and the app judges only the one the build has selected. Measured on the 102 study builds (2026-12-31): 16 main skills have two or more, and in 14 the parts not shown come to 20% or more of the shown one. Some parts happen together (Firestorm's bolts, Ice Shot's shards, Lightning Spear's bolts, Arctic Cyclone's spin and blood waves), others replace each other (Comet and its Fire-Infused version), so they cannot simply be added up.
- 38 of the 102 have a support on the main skill whose removal moves damage by under 0.5% (Vorana's Siege 9, Efficiency II 4, Rageforged II 4, Burgeon II 3): unmeasured or not for damage, so the gain shown for replacing one is an upper limit.
- A planted War Banner with 50 Valour is counted on 31 of the 102; without it the median loses 30% damage, and two also lose resistance.
- What planted banners do to resistances (2027-01-01, engine `unplanted()`): a banner you place gives +25% elemental resistances with Inspiring Leader, more with aura effect (37 and 52 on two study builds), and Dread Banner also raises the caps (+4 on the Knight). PoB counts it all the time, the game only while the banner stands. Checked against the game: Viper Grip on the Knight shows 70% fire and 57% lightning without Dread Banner, exactly what the owner saw. The app keeps the headline numbers as poe.ninja has them and names the banner instead: in Next steps, in Check an item and search results, and under "Assumed true". Banners held up by Enduring Legacy are left out, as they are always on.
- What 15% more elemental penetration gives on the study builds that hit with an element (90 of 102, 2026-12-31), median and best, at 50 / 25 / 0% enemy resistance: no penetration yet (52 builds) 0.4 / 0.3 / 0%, best 29.5 / 19.7 / 0; 1 to 30% (11) 2.1 / 0 / 0%, best 12.8 / 7.0 / 0; over 30% (27) 0.3 / 0 / 0%, best 10.7 / 3.9 / 0. It never takes resistance below 0. A cutoff above 30% hides a gain of 5% or more against a boss on 4 of those 27; at today's 20% it hides a few more (not counted). The rule reads only penetration that is on in the build's settings: Agnar's 50% against frozen enemies does not count unless the enemy is set as frozen.
- Fist of War III: +60% on one slam per 10 seconds. PoB 0.28.0 works the boost out and then never applies it to weapon attacks. Mended, all five builds that use it equal poe.ninja exactly (they were 4% to 38% low).
- Keep it current: 0.26.0 read 50k damage where poe.ninja showed 55k, because quest rewards had moved to the tree.
- One calculation takes about 5 ms, starting an engine about 3.5 s, loading a build 0.3 to 0.9 s, and an engine holds about 0.5 GB (measured). What costs time is repeated loading and waiting in line.
- How many calculations one answer takes (level 45 Knight): passive plan about 1,600, supports for one skill 1,100, anointments 970, Spirit supports 210, loading a build 58. The first three can only get faster with fewer or cheaper calculations.
- Every refresh of a build in PoB also works out what only its own window shows: a cost warning for every skill (a full calculation each) and the Calcs tab. The app skips both since 0.4.0: a load is about 4 times faster (7.4 to 1.8 s on our level 59 Knight), "why" about 3 times, Spirit advice about twice. The passive plan and support search are nearly unchanged: they are 1,000 to 2,700 real trials of about 12 ms. Two cost warnings must stay, the first skill of each other weapon set and the last skill, because they fill in that set's skill list; skipping them all silently lost the other set's skills. After every PoB update run `test/refresh.test.js`, which holds the short refresh against the whole one (`FULL_REFRESH=1`).
- LuaJIT's compiler slows a load down and speeds a search up: over the few calculations of a load it costs more than it saves (off: 5 to 25% faster loads), over the hundreds of a passive or support search it pays (on: 15 to 35% faster). The engines switch it per request; the answers are the same both ways.
- A support can bring the skill that deals the damage: with Doedre's Undoing, PoB names a curse group "Dark Consequences", not Despair. So a skill's numbers are matched by its place in the build file first, not only by name.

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

- Knight, level 38 at first, 59 on 2026-12-28: Arctic Cyclone from Shiversting, with a Squire. The newer character, used for testing.
  - At 59: Arctic Cyclone 13.7k DPS, Fangs of Agnar (from Agnar) 12.6k without any support, life 1,069, mana 694, 46 Spirit free, fire resistance 61%.
  - Closest top builds: 8, cold two-hand sword attackers. All 8 run Berserk, 7 wear Mageblood, 5 Constricting Command, 3 Agnar. Their rare amulets all have melee levels, Spirit and quality.
  - Biggest gains found: Concentrated Area on Arctic Cyclone +30.5%; Concentrated Area and Elemental Armament II on Fangs of Agnar +57.9% to that skill; gloves and both rings first among the gear.
  - At 87 (2026-12-30) against a level 96 Knight with the same skill, swords and settings: Arctic Cyclone 63.1k against 112.2k. Changed one at a time on ours: Pale Sovereign's Demand for Megalomaniac +41.8%, Freezing Mark +13.8% (level 8 gives the same as 16), level 90 +10.1% and one more melee level on the amulet +7.9%. Our supports are better: Rapid Attacks II in his build instead of Swift Affliction II is +14.6%.
  - Pale Sovereign's Demand: the gain is Greater Glacial Affinity, whose fifth step ignores cold resistance and needs 5 worn items with a cold modifier (jewels and runes do not count). With only one of the other two affinities on his jewel it is 14 to 17% worse than Megalomaniac.
  - Glacial's seventh step (+1 level of cold skills, 7 cold items) does nothing for Arctic Cyclone: its gem has no Cold tag (Sword, Melee, Strike, AoE, Sustained, Duration, Channelling, Wind). One more melee or strike level does count: 90.4k to 97.6k with the jewel in. Best second and third affinity measured for our Knight: Moderate Enhancement and Lesser Agility (90.4k in the Ruby socket, 91.8k in Megalomaniac's).
  - Shiversting granting level 20 Arctic Cyclone works as 19 until character level 90. Arctic Cyclone counts as a Strike: Jiquani's Soul Core of Severing gives it a level.
  - At 88 with that jewel (Agility, Enhancement, Glacial) in a fifth socket: 89.9k. Next: Freezing Mark +13.7%, Severing for the Greater Iron Rune on Agnar +6.4%, both 108.2k. A second Farrul's Rune of the Hunt is not possible (Limited to: 1, already in Shiversting). Megalomaniac's Storm Swell adds nothing once cold resistance is ignored.
  - PoB leaves out what Burgeon II (20% more per second channelled, at most 40%) and Ice Bite II (30% extra cold after a freeze, worth about 14% here) do, so a support search calls both worthless. Keep both on Arctic Cyclone. Concentrated Area gains 14% over a working Ice Bite II but halves the area, which the owner refuses: too small to survive in. Elemental Focus (+8%) stops all freezing and chilling, Deliberation (+6%) slows you 30% while spinning, and nothing else beats it by 2%.
  - Ice Bite II works in game (the owner confirmed it on 2026-12-30), so the app's gains for replacing it are too high: it shows 30% for Concentrated Area and 23% for Elemental Focus where 14% and 8% are real.
  - The owner's rule: no more penetration is suggested once the main skill has 20% of it (was over 30% until 2026-12-31: the owner wants it not overvalued, cutoff 20 to 30%), or ignores that resistance. What it has counts passives, jewels, gear and supports together (`penetration` in `engine/server.lua`). It covers supports, passives, anointments, gear stats and augments. Each element is judged by itself; "Elemental" follows the element the skill hits hardest with. Below 20% still gets suggestions.
  - Without Pale Sovereign's Demand (socket empty, level 88) Arctic Cyclone drops from 89.9k to 61.8k and penetration becomes the best stat: 24% cold penetration is there, against 50% enemy resistance. Forces of Nature (3 points, 15%) +23%; Glaciation instead of Combat Prowess as the anointment about +15%; Elemental Penetration +18% for Rapid Attacks II or a working Ice Bite II. Only 26% of resistance is left, so one source nearly does it.
  - Those penetration gains hold only against an unfrozen enemy with 50% resistance, so penetration is not worth taking (the owner's point). 15% more of it gives +19% there, +5% once it is frozen (Agnar's 50% against frozen covers Agnar's hits, not Shiversting's), and 1 to 2% at 25% resistance or less. Elemental Penetration for Rapid Attacks II then loses 4 to 9%. Pale Sovereign's Demand still beats an empty socket by 12% to 46% in every case.
  - Freezing at 88: buildup per hit is cold damage x 2.1 x (1 + 152% increased) over the enemy's threshold. Arctic Cyclone puts in 429k a second, 602k with Burgeon II full, 693k with Ice Bite II too. First freeze: map boss (2.6M at level 79, 4.4M at 82) about 5 to 8 seconds, Pinnacle (13.3M) about 23. Storm Caster adds under 2%. A frozen boss needs more for the next one, falling back over time; PoB lists +500% and 14 seconds but does not use them, so how often is a guess.
  - Neither PoB nor the app counts the boost from Ancestral Advantage (on Bloodied Blade: consuming Parried boosts the next Strike, once every 2 seconds, kept 8 seconds), which the owner uses on Arctic Cyclone. In game the two spirits spin along for the first 3 to 4 seconds only (the owner, 2026-12-30). If they hit in full that is 3 times the damage and freeze buildup for that long: first freeze about 2 to 3 seconds on a map boss, 15 to 17 on a Pinnacle in one spin. Ending the spin when they vanish and boosting again beats spinning on, if getting the next boost takes under about 5 seconds (3 if the spirits hit for half).
  - PoB's own "Freeze Buildup" (0.147% a hit) is wrong when dual wielding: it keeps only the off hand, here the weak one. Both hands give 0.65% per spin hit.
  - Ours (88) against the followed Knight (96) at equal level: level alone takes ours from 89.9k to 102.3k at 96 (98.4k at 90) against his 112.2k. With the 8 extra points on damage (Crystal Elixir, Sand in the Eyes, two Attack Speed) 126.6k, and with Freezing Mark too 143.6k. His lead is Freezing Mark (+13%), the amulet (+16%: 3 melee levels, accuracy) and Severing; ours is Rapid Attacks II and Farrul's Hunt in Shiversting.
  - Rare jewels at 88: Spirit Splinter is worth 1.5% damage, Loath Heart 1.4% damage and 7.1% effective HP (all from its mana-before-life line; its cold penetration does nothing with Glacial). Judged on spin plus blood waves plus bleeding, with crits counted fairly (324.7k, see the next line), the best damage lines at maximum are critical damage bonus (+2.8%, nothing without crits), damage against Rare and Unique or with an active Charm (+2.5%), ailment magnitude (+2.4%), damaging ailment magnitude with critical hits (+1.7%, nothing without crits), elemental or cold damage (+1.6%) and attack speed (+1.3%). The only strong survival line is 6% of damage taken from Mana before Life (+7.8% effective HP, Sapphire only), and it adds up over two jewels. Rare jewels cannot roll maximum Life for the player. For damage and survival: two Sapphires with that line, ailment magnitude and cold or elemental damage (+4.4% damage and +7.8% effective HP over the current two, for about 111 exalted and 6 chaos on 2026-12-30).
  - Two things make PoB overrate crit lines on bleeding. It applies "magnitude of damaging ailments with critical hits" to every bleed, crit or not (it still gains 3.1% with crits turned off). And it gives all wave hits Agnar's crit chance (12.4%), though half are Shiversting's (5%), so it has a critical bleed up 49% of the time; Agnar's hits alone give 29%.
  - Megalomaniac for survival at 88 (Viper Grip on): Lucidity with Deterioration against Captivating Companionship with Storm Swell is +5.5% damage (Deterioration's ailment magnitude feeds the bleeding), +3.3% effective HP and +6% physical hit. PoB leaves out the 5% of hit damage the companion takes, which closes the survival gap while it is near. Of some 200 listings of ten defensive notables (2026-12-30) no cheap one is clearly safer than Captivating Companionship: Saqawal's Hide with Shadow Dancing, 10 divine, is the best value at +7.2% (+3.5% once lightning is capped), Knight of Izaro starts at 45 divine for +2%. Signed out, the site takes one "Allocates" line per search; lists of 6 or more are refused.
  - Bat Idol (one boots socket, limit 1, level 50) drops Blood Ground while moving, and the game's text for Blood Ground says "Cyclone: Becomes Blood-Enhanced". Guides confirm it for Cyclone, and the owner confirmed on 2026-12-30 that it works for Arctic Cyclone from the Squire's boots: the Squire's ground counts for the player's skills, so the player's own boots keep their rune. With it, judge this Knight on spin plus waves plus bleeding, not on the spin alone. On the Knight, spin with waves and bleeding is about 3.6 times the spin alone, so keeping the waves up matters more than any jewel. In the player's own boots it would replace the soul core (-4 to -6% effective HP). Price reports disagree: 8.6 divine (poe.ninja, 2026-12-25) and 90.
  - The Squire's boots: a shocked enemy takes 26% more from Arctic Cyclone (20% shock and The Taming's 12%). The Taming counts as boosted by Shocked Ground only 49% of the time, so Wake of Destruction is not fully replaced by it. Loyalty sends 10% of hit damage taken to the Squire, so his life matters too.
  - The Squire's gloves (2026-12-30, from item data, not tested in game): Deathblow is the pick, 2 to 3 exalted. Its Culling Strike kills at 35% life (normal), 20% (magic), 10% (rare), 5% (unique). Sine Aequo, 10 chaos up, immobilises at 50% buildup; its "Enemies Immobilised by you take 20% more Damage" line is only on copies from before 0.5.0. Exposure from Blessed Bonds adds little to a build whose penetration already reaches 0 on frozen enemies.
  - The Squire as tank and buffer (2026-12-30, from item data, not tested in game): Perfidy (body, 5 to 10 exalted) avoids 10 to 30% of each damage type and Intimidates enemies near him (10% increased damage taken, 10% reduced damage dealt): +8.1% damage and +15.2% effective HP for the Knight in PoB. Leer Cast (helmet, 1 exalted) is +6.7% damage for the Knight. The Brass Dome (4 to 5 exalted) has about 2,900 armour, 3,470 at 20% quality, so it shares 350 to 450: +8 to 9% effective HP if the Knight's own increased armour applies to it, about +3% if not (unknown which), and no damage. Perfidy beats it either way. Merit of Service (gives allies his block chance) had no listings. No item or minion support in the data taunts. Brutus' Brain makes a minion unable to take damage, so Loyalty and aggro may stop working with it.
  - Other sources of Intimidate for the Knight (item, gem and tree data, 1.0): Fearful Paralysis (notable, 4 points away; 4 seconds whenever you Immobilise, and a freeze counts), For Justice (4 points; Boosted Skills only, so just the Ancestral part of the spin), Her Declaration (support for persistent buffs, 30 Spirit; 4 seconds as enemies enter your Presence), Blackheart (ring, 25% on hit), Wulfsbane (shield, on block), the Intimidate warcry (8 seconds). It is one debuff, so none adds to Perfidy.
  - Runemastered Knight Armour (Perfidy's base): 175 Armour, 159 Evasion and 130 Runic Ward, against 195, 176 and 0 on the normal one; needs level 55, 49 Strength and 49 Dexterity instead of 45, 41 and 41.
  - Augments on the Squire that reach the Knight or the enemies (item data, only Bat Idol tested in game): Legacy of The Fallen Formation (body: allies regenerate 2% of his maximum life per second), Legacy of Deathblow (gloves: Culling Strike), Greater Rune of Nobility (weapon: 10% chance to inflict Exposure, worth under 1% because the Knight's penetration already covers it), Legacy of Rondel de Ezo (buckler: Enfeeble on block), Legacy of Wulfsbane (shields: Intimidate on block, wasted beside Perfidy).
  - Tanky gloves for the Squire (trade, 2026-12-30): The Prisoner's Manacles, about 1 transmutation orb: +100 life, 15 to 30 life regeneration per second, 20 to 40% lightning resistance, around 260 armour; needs 64 Strength and 64 Intelligence, and the wearer cannot immobilise. The Master's Reach recoups 80 to 100% of damage from enemies with an Open Weakness (Skewer applies those) but starts at 40 divine.
  - Vestige of Darkness on the Squire (the owner wears it on him with Perfidy, 2026-12-30): Blind on enemies near him is +8.3% effective HP for the Knight, +24.8% together with Perfidy's Intimidate; Leer Cast instead would be +6.7% damage. Blind adds no damage against PoB's default boss (1,175 evasion: 1,943 accuracy already hits 100%), but on evasive enemies it does: 85 to 91% hit chance at 3,000 evasion, 65 to 72% at 6,000. "The Bodach haunts your Presence" is not in PoB. Stat text on ninthskygames: it manifests every 3 seconds, 5% faster per enemy Power in your Presence; damage unknown. A boss has 20 Power, so about every 1.5 seconds, or 1 second with Redblade Banner on the same wearer (calculated, not timed in game).
  - "Enemies in your Presence" uniques for the Squire (item data, 2026-12-30): helmets Blood Price (at least 10% of enemy life reserved, so about 11% faster kills), Vestige of Darkness and Sandstorm Visage (Blind); bodies Perfidy (Intimidate), Gloomform (Blind), The Coming Calamity (no elemental resistances, only +3.3% on a 50% resistance boss), The Auspex (slow); shield Redblade Banner (double Power, and Glory gained equals the enemy's Power, so banners, Sandblast and Shock and Awe charge twice as fast near him). The owner moved the Squire from Redblade to Svalinn: 26% block rolled twice is about 45%, against 31 to 34% on Redblade. No boots; the gloves Gravebind take kill credit away from the player.
  - Burning ground while walking (PoB 0.28.1 data, 2026-12-30): from items, no ascendancy or keystone in the 1.0 tree does it. Birth of Fury (boots) grants the skill Flamewalker; Pragmatism (body) with the charm Beira's Anguish drops Ignited Ground at 20% of maximum life. The notable also called Flamewalker only gives 15% extra fire damage while standing on Ignited Ground.
  - The Squire's weapon (2026-12-30, not tested in game): Skewer only works with swords. Its Weakness covers 8% of the enemy's life, grows 2% per second while the enemy bleeds, and enemies inside an open Weakness take 20% more damage. Elysium (1 exalted) breaks 100 to 150 armour per hit; fully broken armour is +1.9% for the Knight. Sacred Flame (sceptre, 4 chaos) gives him +4.2% damage and 43 life per second but switches Skewer off, but the Squire cannot hold a sceptre in his main hand (owner, in game), and a guide says he takes melee weapons only; the off hand is untested. Guides also warn that a shield or off-hand sword can make him stand and block or parry instead of attacking, less often since 1.0.1.
  - Elemental grounds on Arctic Cyclone (PoB, `CycloneCold/Fire/Lightning`, with waves and bleeding counted): Shocked +3.4%, Ignited +3.1%, Chilled +5.9%, on top of the shock itself. All three together would be +12.4%, but players report that a 1.0 hotfix lets Cyclone hold one element at a time (not confirmed officially), so a second ground may push out the shock. PoB cannot read The Taming's ground chances. Sources: Frost Nexus (support, 8 second Chilled Ground around frozen targets, any skill that hits), Birth of Fury (boots, Ignited), Beira's Anguish (charm, Ignited for 4 seconds). Never trade Burgeon II for one: it is up to 40% more damage, which PoB leaves out.
  - More life at 88: Medved's Boon is 1 point away (+82 life, +4.5% effective HP). +100 life is worth +5.8%. The Topaz Ring and the amulet have no life, the gloves only 19. The Topaz Ring also carries 46% of the lightning resistance and 26 Strength the build needs, so a replacement must be another Topaz Ring with life, Strength and lightning resistance: 3 divine bought +150 life, +0.8% damage and +8.2% effective HP, 120 exalted bought +107 life and +5.9% (2026-12-30). Neither ring breaks an affinity: 6 cold items become 7, 5 attack items stay 5, speed stays 1. Resistances stay at the cap only while Dread Banner is planted. Inspiring Leader gives 25% elemental resistance per banner (12% each for the two in Enduring Legacy) and PoB's `bannerPlanted` counts all of them: 95% fire and 82% lightning in PoB against 70 and 57 in the game (the owner's sheet), an exact match with Dread Banner off, where the caps are also 4% lower. Always check resistances with the Dread Banner group disabled. Fix found: gloves. His have +2 melee levels and only 19 life, so a replacement needs those levels; 1 divine buys them with 113 life, 28% lightning and more cold damage. Fire then still needs 5 or 6% (Vorana's Boon, 1 point, or a fire rune in the boots). An item typed in by hand has no modifier tags in PoB, so affinities do not count it. Signed out, a trade search with a count group or a pseudo total beside exact lines is refused as too complex; one item type with four exact lines is accepted.
  - Arctic Cyclone in Blood Stance (after Bloodied Blade consumes Parried or a Frenzy Charge) sends out blood waves for up to 6 seconds, which always inflict bleeding. PoB keeps them in part 3 ("Blood-Enhanced") and shows only the spin: spin 89.9k; waves 252.9k, of which 118.3k is bleeding. The spin itself has 0% chance to bleed. So the spin-only numbers here, freeze buildup included, are too low for Blood Stance.
  - Testing trap: rolls are stored by line number (`ModRange`), and PoB rebuilds the rune lines from the rune names, so another number of lines shifts every roll below. Write the rolled values into the text and drop the `ModRange` entries before a rune test.
- Assassin, first noted at level 82 (88 on 2026-12-27), league Conquerors of Wraeclast. Dual daggers: Armageddon Barb and Entropy Bane.
- The assassin's main skill is Blade of Night (48,957 DPS at level 82, about 130,000 at 88), then Shadow Assault. Effective HP went from 3,571 to about 6,500.

## Still to learn before "Generate a build"

- Which other active skills, Spirit skills and utility skills support each playstyle. Research real builds; don't guess.
- What counts as mid-tier gear at level 70 for each slot. The 102 top builds don't answer this: they are level 90 to 100.
- More minion and companion builds: only 3 of the 102 count as minion builds, too few to learn from.
- Builds per weapon type: started, stopped by the owner. Traps (1), spears (2), daggers (3) and crossbows (3) are thin.

## Ascendancies: what they change for gear and advice

From a study of all 508 ascendancy entries in Path of Building's `TreeData/1_0` (26 ascendancies, 496 takeable). Measured on the study builds.

- Abyssal Lich is not a tree of its own: it is the Lich tree, with an "Abyssal Lich" option on the passives that differ.
- Smith's Masterwork (9988): only a Normal body armour can be worn. Path of Building does not read that line, but drops the twelve "Body Armour grants" bonuses on any other rarity.
- Unfurled Finger (34785) opens "Ring 3". An empty one is a plain gain: a rare ring there gave ritualist-056 +15% effective HP, while in the other two slots it was a loss.
- Runic Meridians (39552): five sockets on the body, runes only, saved as `<RuneSlot>`. They count toward a rune's limit.
- Crystalline Phylactery (17788): a jewel socket inside a passive, for a jewel that is not unique, at double effect. Path of Building also lets uniques in. Which jewels count as "Basic" is not settled; the app leaves out uniques and Time-Lost ones.
- Counted as always on by Path of Building: Sorcery Ward's barrier, Eternal Life, the "less" of Phased Form. Counted only when told: Tailwind, Unbound, Demon Form, Rage. Effective HP on those builds looks odd for that reason.
- Rage was counted at the build's own maximum for a few hours on 2026-12-28 and taken back the same day: only 50 of 99 builds then matched poe.ninja (shaman-059 24.8M against 11.1M). The owner's rule since: poe.ninja is the standard, and no number may be more than 5% from its.
- Split Personality (jewel): you can also allocate from another class's starting point. Seven study builds wear it. Everything taken from that start hangs on the jewel, so replacing it is judged without those passives.
- 101 of 264 ascendancy notables have a line Path of Building does not read, and 77 of 167 taken ones change no number when removed. Infiltrator, Chronomancer and Master at Arms warbands are nearly invisible to it. Never rank them by its numbers.
- More resistance can lower damage: "Enemies in your Presence have Lightning Resistance equal to yours" (ritualist-054, -14% from +30% lightning resistance).
- After every Path of Building update: `node src/patch-pob.js` first, then `node tools/check-ninja.js`. The patch stops when the code it expects has changed: see whether the new version mended that fault itself.
- `web/tree.js` is drawn from Path of Building's data: run `tools/build-tree.py` after every Path of Building update, or new passives are missing from the page.

## Keystones: what gear and advice must know

From a study of the 38 keystones on the 1_0 tree, 20 of them taken in the 104 study builds. None sits in an ascendancy.

- Keystones also come from 13 uniques, the Flesh Crucible jewel, three Legacy runes and two timeless jewels. Giant's Blood from a jewel counts like the one on the tree: replacing Flesh Crucible costs first-01 its second weapon, -67% damage.
- Path of Building does not read 19 lines on 11 keystones, three each on Resonance, Ritual Cadence and Elemental Equilibrium, two on Unwavering Stance. So what a keystone swap changes is named, not only measured.
- Chaos Inoculation: life, life regeneration and chaos resistance are worth nothing, and no search asks for them. Blood Magic: the same for mana. Embrace the Night: no Spirit at all.
- Under Blood Magic a support raises the life cost, not the mana cost: skills on tactician-070 cost up to 294 life a use.
- Iron Reflexes: Path of Building rates 12 of 13 builds higher in effective HP without it, up to +96%. Left as it is: changing it would change scoring for everyone.
- Pain Attunement counts as always on when "been hit recently" is set; the real window is 8 seconds.

## Main-tree notables: what advice must know

From a study of the 1,069 notables on the main tree (28 with another version for some classes): 2,709 held ones taken away one at a time on 104 builds, every other one added once.

- Path of Building reads 1,607 of their lines in full, 173 in part, 194 not at all; 299 notables have a line it does not read. 405 never move damage or effective HP on any build, and 102 of those are held by top builds (Battle Trance 23, Paranoia 16, Reverberating Parry 12). So a measured nothing is not worthless.
- A respec judges every notable of a branch alone. One that measures under 0.5%, or whose loss looks like a gain because only its downside is read (Roil), is not handed back.
- Free Spirit counts like an attribute requirement in passive advice: 21 held notables on 12 builds push it below zero when taken away (The Soul Meridian on 10).
- With two weapon sets, a swap that costs the other set more damage than this one gains is dropped. The page opens on the set the build was saved with: 16 of 104 were saved on the second (deadeye-018: 1.1M on the first, 23.3M on the second).
- Damage-type words match whole words: "Aftershock" is no lightning and "fire an additional Projectile" no fire.
- A helmet or gloves can hold an anointment too (Raven-Touched Shard, 31 of 104 builds). Replacing the item loses it, and Check an item and the listings say so.
- What gains rest on: charges, Withered stacks and active flasks are named with the other assumptions.
- "Within 2 metres" is always on in Path of Building and "further than 6 metres" never, for bows too. Left as it is: poe.ninja does the same.
