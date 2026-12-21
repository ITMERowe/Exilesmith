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

## Gear that changes the build

- A unique belt on the owner's character keeps Execute III always active.
- A coin gives 50% increased damage to ancestrally boosted attacks.
- Martial Artist's Way of the Stonefist (ascendancy node) changes the equipped gloves' stats. PoB does not calculate this, so the app converts the gloves first (`src/stonefist.js`, table from poe2db in `web/stonefist.js`). A converted roll is placed at the same point of its new range; that is our assumption, not a documented rule. Support gems are not checked for it. Hollow Palm is a similar special case.

## Mana

- Recovery = mana regeneration + mana leech + any flask that applies its effect constantly.
- Cost = mana per second spent attacking nonstop.
- Runes (augments) in gear can matter for mana, not only the flask and passives.

## Weapons and skill levels

- "+ to Level of all Melee Skills" counts from both daggers. Measured: about 5% damage per level.
- A higher skill level can lose to more crit chance, added damage and a better rune. Compare total damage, not one line.
- Price a rune swap before buying a new weapon. Measured: Fenumus' Rune of Agony on the current dagger gave +7.3%; the 2 divine dagger with the same rune line gave +15%.
- Rune lines PoB cannot read (for example Armour Break on ambushing hits) are not in any damage number.

## Skills and gems

- One skill cannot use the same support twice, at any tier. Up to 5 supports per skill.
- Spirit skills reserve Spirit (examples: Wind Dancer 30, Grim Bargain 60, Withering Presence 30, Ghost Dance 30).
- Gem colour is its attribute: red Strength, green Dexterity, blue Intelligence.
- Gem cutting window weapon groups: Dagger & Trap, Quarterstaff, Occult, Elemental, Primal, Mace, Sword, Crossbow, Bow, Spear.

## The owner's build (snapshot, December 2026)

- Assassin, level 82, league Conquerors of Wraeclast. Dual daggers: Armageddon Barb and Entropy Bane.
- Main skill Blade of Night (48,957 DPS measured), then Shadow Assault. Effective HP 3,571.

## Still to learn before "Generate a build"

- Which other active skills, Spirit skills and utility skills support each playstyle. Research real builds; don't guess.
- What counts as mid-tier gear at level 70 for each slot.
