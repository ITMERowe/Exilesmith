# Exilesmith design

Update this file whenever a design rule or decision changes.

## Themes

| Theme | Where | Notes |
|---|---|---|
| Dark | base rules in `web/build-viewer.html` | default |
| Light | `html[data-theme=light]` in the same `<style>` | text at least 4.5:1, pale yellows darkened |

## Rules for every theme

- A theme changes the skin only. Same layout, same element positions and sizes as Dark.
- Text contrast at least 4.5:1, including grey text. Keyboard focus stays visible.
- Icons sit on a transparent background (`icon-ui.png`, `icon-light.png`).
- The settings sheet opens from the right, below the top bar; no close button, click outside closes.
- No game art, textures or logos in the repo. Everything is drawn here (CSS and inline SVG).
- Item popups can be hovered and tabbed into so their links work. Under 821px they are a sheet at the bottom, or at the top for items low on the screen.
- The passive tree has no colour legend; a node's tooltip names its weapon set.
- While a search reads, the results area shows grey placeholder cards in the shape of a result (`.skel`); matches replace them as they are found, and one full row of them, as many as the width fits, stays below the list until the search ends. The pulse stops under reduced motion.
- Result cards stack per column, each under the one above it, so a tall card leaves no gap in its neighbours.
- A result card's border takes its verdict colour: green upgrade or small upgrade, amber trade-off, red for a downgrade or a loss; "No real change" stays neutral.
- A search that stopped early shows a short amber pill beside the slot's heading (`.stopped`), and its tooltip has the full reason. While the trade site's cooldown runs, the pill counts it down live and the Upgrade button becomes the same timer, disabled.
- Skill and support gems show their poe2db icon in a round frame ringed in the gem's attribute colour (`gemicons.js`, built by `tools/build-gem-icons.js`). The images are linked from poe2db, never stored in the repo; a support gem is its icon alone and shows its name in a pill when hovered or focused; the ring and the pill take the gem's attribute colour (red Strength, green Dexterity, blue Intelligence); a gem with no icon shows its name.
- The Stats card opens with the ascendancy's face portrait (`portraits.js`, built by `tools/build-portraits.js`), its name and the level. The image is linked from poe2db, never stored; with no portrait the name and level stand alone.
- The passive tree's node list is in three dropdowns (ascendancy notables and keystones open, other notables closed; small ascendancy nodes are not listed), ascendancy then keystones then notables, each nearest to the starting point first. Each node has its poe2db icon (path in `tree.js`, linked not stored) in a round frame ringed orange for a keystone and gold for a notable; the anointed notable carries an "Anointed" pill.
- Check item: the left column is the paste box (with Paste and Clear buttons) and, once pasted, the item drawn as its card; the right column is one verdict card per slot, with the item it replaces and the gain and lose lists. A paste, a drop or the Paste button compares at once; typing alone does not. There is no screenshot reading: that needs image recognition, which would make the app heavy.
- Motion: new content rises in over about 0.3 s (verdict cards stagger, the portrait, the pasted item card, an opened node dropdown); icons grow a few percent on hover; every moving part is switched off by the reduced-motion rule.
- Sizes come from one scale. Font sizes: 10, 11, 12, 13, 14, 16, 18, 20, 24, 28 px. Corner radii: 4, 6, 8, 10, 12 px, or fully round. Gaps, padding and margins: 2, 4, 6, 8, 12, 16, 20, 24 px (32 and 40 where a page needs more air). A new rule uses a value from these lists.
