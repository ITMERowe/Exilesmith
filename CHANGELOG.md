# Changelog

Versions before 0.3.5 are described on the [releases page](https://github.com/ITMERowe/Exilesmith/releases).

## 0.4.0

The numbers now match poe.ninja, builds load several times faster, and every suggestion knows what your uniques, keystones and ascendancy do.

### New

- Damage and effective HP are within 5% of poe.ninja, checked on 102 top builds
- Augment suggestions: which rune, soul core or idol to put in the gear you wear, and what better augments would add to an item on trade
- Suggestions learn from top builds. Passives, supports, anointments and gear stats that builds like yours use count for more, and useful ones that no damage number shows are named too
- Items that take a slot away are understood: The Bringer of Rain blocks body armour, one-ring uniques block the other ring, and Giant's Blood on gear holds up your second weapon. Trade results and Check an item say what comes off
- Replacing an item that gives a skill warns you that the skill goes with it, and is compared without that skill
- Trade results also show keystones and anointments you would lose or gain, and any line Path of Building can't count
- The passive tree lists keystones from gear, jewels and runes, and shows what a timeless jewel turned your passives into
- A third ring slot when Unfurled Finger opens one, up to six charms when your belt allows them, and rune tattoos from Runic Meridians

### Improved

- A build loads up to four times faster, and switching to another build no longer waits for the last one
- Next steps shows what kind of step each one is, with round pictures for skills and passives and all details on hover
- A gear search reads up to 50 listings instead of 150, and the app waits sooner between searches, so the trade site should lock you out less often
- A gear search hides trade-offs with a big loss (over 15% damage or effective HP, or 20 resistance) until you ask to see them
- Gear ratings use one scale: red up to 33%, yellow up to 66%, green above
- The Upgrade button is back, on the Gear page only
- Skills held by another skill, like the Squire's, look different from support gems
- The page opens on the weapon set the build was saved with
- A skill that Path of Building rates by the use shows damage per use, as poe.ninja does
- Mind Over Matter and passives like it are suggested only when you have the mana and regeneration for them

### Fixed

- Some skills could show numbers from the build you had open before
- A skill whose damage comes from a support, such as Despair with Doedre's Undoing, showed no damage
- Respec swaps no longer hand back passives Path of Building can't measure, or cost your other weapon set damage
- Damage of Fist of War and Charged Staff, and effective HP with Runic Ward, were wrong in some builds
- Gear ratings failed after a restart while the trade site had you locked out
- Maximum hit showed "NaNk" with Chaos Inoculation

### Hotfix 1

- A resistance that only reaches its cap while a banner you place is planted now says so, in Next steps, Check an item and trade results, for example "Fire resistance is 70% until you plant Dread Banner". An item that causes this is a trade-off, not an upgrade
- The banners counted as planted are listed under "Assumed true" in the support suggestions
- Elemental penetration is no longer suggested once your passives, jewels, gear and supports already give 20% for that element

### Hotfix 2

- Passive tree advice, support suggestions and gear ratings are ready sooner, and a build opens faster when you paste its code
- Passives that only help weapons your main skill can't use are no longer tried or suggested. This goes by the skill, not by what you wear, so Hollow Palm and Facebreaker builds keep theirs
- Loading another build stops the old one's trade search, and its late answers no longer show up in the new build
- Builds with several passive trees are read from the tree that is chosen
- Upgrade searches for another weapon set judge the skill you use with that set
- Suggested Spirit skills fit in the Spirit that the suggested supports leave
- A weapon search asks the trade site for the strongest weapons first, with fewer requests
- Check an item shows quality, requirements and modifier tiers correctly, also on two-handed weapons, and no longer hangs when you edit the text
- Typing a minimum life in the Upgrade filters now counts
- Limited runes tattooed with Runic Meridians count as worn
- Settings can be opened before a build is loaded, and an empty gear slot opens its upgrade search
- The installer checks for free disk space first, and an update that did not work is offered instead of tried again at every start

## 0.3.5

Damage over time, companions and Rage now count, and passive suggestions grow your tree toward what your main skill deals.

### New

- Poison, bleeding, ignite and other damage over time are part of a skill's damage. When most of it is over time, the skill shows a DoT pill instead of the damage bar
- Companions and minions show their own damage, speed and crit, each companion under the name of the beast you tamed

### Improved

- Passive suggestions plan a whole tree, so they lead to strong notables further away instead of staying in one cluster
- Passive suggestions fit your main skill: no fire passives on a cold build, while poison, bleeding and ignite builds get the passives they need
- Gear rating compares with what your item's base can really roll, without expecting the very best tiers. Strong items no longer look poor
- When a build does not say how much Rage it has, full Rage is counted if a skill, support or item keeps feeding it
- Item popups show only while you point at the item, and clicking an item finds its upgrades. The Upgrade buttons are gone
- The equipment list shows gear first, then jewels, then Coins and the Squire

### Fixed

- Rageforged is suggested only when you gain enough Rage to pay for it, and Minion Pact no longer is
- Passives your amulet or another item already gives are not suggested again
- Builds that lose more life than they regenerate got no passive suggestions
