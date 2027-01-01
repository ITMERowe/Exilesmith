# Exilesmith

A local build viewer and upgrade finder for Path of Exile 2. It loads a Path of Building import code and calculates with Path of Building's own engine.

Exilesmith is a fan project. It is not affiliated with or endorsed by Grinding Gear Games.

## What it does

- Opens on an Overview: your stats, your gear in the game's layout with a rating for each item, your skills, and the next steps for stats, gear and skills.
- Rates worn gear against what your level can realistically get, counting what only a unique brings.
- Shows your gear, skills and passive tree, with your ascendancy portrait and level on the Stats card.
- Lists the passive nodes you took as ascendancy notables, keystones and notables, nearest the start first, with the anointed notable marked.
- Searches the official trade site for gear upgrades (signed out, no login cookie).
- With Way of the Stonefist, converts gloves into the Fists of Stone they become (table from poe2db) and searches and compares on that.
- Two themes: dark and light.
- Breaks down a skill's DPS: each weapon's damage step by step, and what adds to damage, speed and critical hits.
- Counts poison, bleeding, ignite and other damage over time, and shows the damage of companions and minions.
- Suggests better support gems, leaving out retired gems and ones that add a cooldown or condition.
- Suggests supports for Spirit skills: first what the character is short of (mana, life), then damage or survival, within the Spirit you have left.
- Upgrades and compares the jewels in your tree sockets.
- Has gear slots for the Knight's Squire: paste an item to compare it, or search trade by its stats.
- Matches poe.ninja's damage and effective HP within 5%, checked on 102 top builds.
- Suggests augments (runes, soul cores, idols) for the gear you wear and for items on trade.
- Weighs suggestions by what top builds like yours use.
- Knows what uniques take away or give: blocked slots, skills, keystones and anointments.
- Warns when a resistance is only at its cap while a banner you place is planted.
- Suggests the next passives as a route toward what your main skill deals, and respec swaps that show what you gain and lose.
- Checks a single item you paste (copied in game or from trade): shows its item card and a verdict for each slot it could replace.

## Run it

You need Windows, [Node.js](https://nodejs.org/), git and [Path of Building (PoE2)](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2) installed.

```powershell
powershell -ExecutionPolicy Bypass -File setup.ps1
```

```powershell
node src/serve.js
```

Then open http://127.0.0.1:8765/build-viewer.html. The server listens on your computer only.

Run `setup.ps1` again after updating Path of Building.

## Desktop app

`npm install`, then `npm start` to run it, or `npm run dist` to build the installer into `dist/`. That gives `Exilesmith-Setup.exe` and `Exilesmith-Portable.zip` (unzip and run `Exilesmith.exe`). Both carry their own copy of the Path of Building files they use. If Path of Building (PoE2) is installed and is the same version or newer, its files are used instead.

The installer asks where to install and whether to add a desktop shortcut, then shows the install, and asks whether to launch the app. The uninstaller asks whether to remove your saved build and settings too.

A small window opens first and checks GitHub for a newer release. If there is none, the app opens. If there is one, an installed copy downloads the installer, checks it against GitHub's checksum and updates itself; Skip opens the app without updating. A portable copy cannot replace itself, so it opens the download page instead.

## Layout

| Path | What it is |
|---|---|
| `src/` | Local server, gear and anointment search, desktop window |
| `web/` | The interface (`build-viewer.html`) and its generated data files |
| `engine/` | Runs Path of Building headlessly |
| `tools/` | Scripts that regenerate the data in `web/`; rerun from the project folder after a game patch (Python 3) |
| `installer/` | Builds the installer and the portable zip |
| `docs/` | Roadmap, game and build notes |
| `setup.ps1` | Fetches what is not in the repo |

## Limits

- Numbers are only as good as Path of Building: lines it cannot read are not counted.
- Path of Building does not calculate the Squire, so its gear shows no damage figure.
- Calculating can use up to about 2 GB of memory for a short time; with little free memory it uses less and takes longer.
- Passive suggestions score main skill damage and effective HP, not things like area.
- Icons are linked from poe2db and need an internet connection.

## Plans

See [docs/ROADMAP.md](docs/ROADMAP.md).

## Credits and licence

GPL-3.0, see [LICENSE](LICENSE). The upgrade search is adapted from [poe2-upgrade-checker](https://github.com/ets-public/poe2-upgrade-checker) (GPL-3.0). Calculations come from [Path of Building Community](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2) (MIT). Item data and icons are from [poe2db](https://poe2db.tw). Game content belongs to Grinding Gear Games. Exilesmith is a fan project, not affiliated with or endorsed by Grinding Gear Games.
