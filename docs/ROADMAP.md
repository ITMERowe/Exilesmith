# Exilesmith roadmap

## 0.4.1
- One copy of Path of Building instead of two. The calculation engine (`engine/pob`) and the upgrade checker (`upgrade-checker/vendor/pob/src`) each keep their own, and they are the same except for two helper files. Saves about 65 MB installed; the installer already holds one copy, so it stays the same size. Both engines find their files differently afterwards, so test everything again.

## Before 1.0.0
- 0.4.0 used for a week or two without a wrong number or a crash.
- The current Path of Building bundled, with all 102 builds still within 5% of poe.ninja.
- Live trade searches checked for every gear slot.
- A new player can install it, load a build and follow the advice without help.

## Later

### Upgrade advice fixes
- Block a repeated support gem by its category, as the game does, not only by name.
- Do not suggest a lineage support that another skill already uses.
- Do not offer a support for replacement first just because Path of Building cannot measure it.

The wider upgrade design is kept locally in `_local/UPGRADE-LOGIC.md`.

### Crafting guide
- Pick or paste an item, choose the modifiers that matter, and get the materials, the order, the chance of each step and the likely cost beside the price of buying one.
- The rules and a first test are in `POE2-KNOWLEDGE.md`, "Crafting". The design is kept locally in `_local/CRAFTING-GUIDE.md`.

### Generate a build (not in the repo yet)
- Fill out the gear with mid-tier gear at level 70. Generate the items; no calls to the trade site.
- Fill out the other skills, spirit skills and other skills that enhance the playstyle. This needs more knowledge of proper builds first.
- Character and ascendancy choices: none of character, ascendancy and main skill is required, but at least one must be chosen. Only main skill works so far.

The work so far is kept locally in `_local/make-a-build/`.

### Loading characters
- List the builds saved in Path of Building's folder in Load build, and offer to reload one when it is saved again (set aside for now, 2026-12-27).
- Sign in with a Path of Exile account, once Grinding Gear Games accepts new applications.

### Check item
- Read an item from a screenshot. It needs image recognition, which would make the app much heavier.

### Stats card
- A character name box, typed once and remembered. Path of Building codes do not carry the name.
- Attribute rings for skills whose gem attribute is unknown, which show a neutral ring now.
