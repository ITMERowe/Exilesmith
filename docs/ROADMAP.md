# Exilesmith roadmap

## Later

### Upgrade advice fixes
- Block a repeated support gem by its category, as the game does, not only by name.
- Do not suggest a lineage support that another skill already uses.
- Do not offer a support for replacement first just because Path of Building cannot measure it.
- Update anointment recipes from the 0.5 tree, so notables without a recipe are offered too.

The wider upgrade design is kept locally in `_local/UPGRADE-LOGIC.md`.

### Generate a build (not in the repo yet)
- Fill out the gear with mid-tier gear at level 70. Generate the items; no calls to the trade site.
- Fill out the other skills, spirit skills and other skills that enhance the playstyle. This needs more knowledge of proper builds first.
- Character and ascendancy choices: none of character, ascendancy and main skill is required, but at least one must be chosen. Only main skill works so far.

The work so far is kept locally in `_local/make-a-build/`.

### Electron app
After the current web version is all good.

- The installer must do what `setup.ps1` does today, so the user runs no script: get the upgrade checker and copy the Path of Building files (`engine/pob`, `upgrade-checker/vendor/pob`) as part of installation.
- It needs Path of Building (PoE2) installed. If it is missing, the installer says so.
- Users should not need git or Node: ship the upgrade checker and the built `pobhost.exe` inside the app.
