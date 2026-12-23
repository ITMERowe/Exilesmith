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
- A skill row reads name, DPS with its unit (dropped in the two-column layout), a damage-type bar whose length is that skill's DPS against the strongest one, its supports, and a chevron. Rows that open tint on hover and while open. Every row is 64 px with the same columns; a single column of skills is at most 1040 px wide and centred. Columns are 16 px apart; numbers end on one line and their bars run on a faint full-length track.
- An opened skill shows its numbers as tiles (label over value) in two rows that each fill the width: average hit and damage per hit (physical, elemental in their colours, chaos), then speed, crit chance / multiplier, hit chance and total DPS. Under the tiles, "DPS breakdown", closed until clicked: the sum (average damage × uses per second), how that average comes about (per weapon, one row per damage type read in calculation order: base, converted, with extra, bonuses, hit, crit, enemy takes; the Damage groups carry the same step numbers). Under the sum, "What to add next": one row of small pills (add first, green; then next; skip, muted) with the DPS gain per 10% more and the reason in the tooltip, then one short line on base damage and crit, worked out from the totals shown. The dropdown then reads in two sections: Damage first (the weapon tables, then its modifiers in three columns that follow the step numbers), then Speed and critical hits below. Each line the kind of source as a coloured pill (passive gold, item blue, support green, skill pink), its name and its value. The sum is three large figures, each weapon sits in its own tinted panel, and damage types keep their colours. The breakdown stays quiet: space rather than rules, a dash for zero, short labels, a list longer than six shows its five biggest with an "N more" button, and an item's base type is in its tooltip.
- A round button with the Upgrade double-chevron ("Find better supports") ends a skill's row of support icons, always on the same line; its recommendations drop down from the button in a popover (closes on outside click, Escape or scroll). The popover is one card: the skill's name, then a row per socket (replace, best swap, also good), rows split by rules rather than boxed. Every gem shows its icon ringed in its attribute colour; costs sit under the name, and a gem in use on another skill is noted in gold.
- In the app, a window narrower than 1280 px zooms the whole interface down with it (to 65%, and the window stops narrowing at 832 px) so layouts keep their shape; a browser tab does not.
- While a search reads, the results area shows grey placeholder cards in the shape of a result (`.skel`); matches replace them as they are found, and one full row of them, as many as the width fits, stays below the list until the search ends. The pulse stops under reduced motion.
- Result cards stack per column, each under the one above it, so a tall card leaves no gap in its neighbours.
- A result card's border takes its verdict colour: green upgrade or small upgrade, amber trade-off, red for a downgrade or a loss; "No real change" stays neutral.
- A search that stopped early shows a short amber pill beside the slot's heading (`.stopped`), and its tooltip has the full reason. While the trade site's cooldown runs, the pill counts it down live and the Upgrade button becomes the same timer, disabled.
- Skill and support gems show their poe2db icon in a round frame ringed in the gem's attribute colour (`gemicons.js`, built by `tools/build-gem-icons.js`). The images are linked from poe2db, never stored in the repo; a support gem is its icon alone and shows its name in a pill when hovered or focused; the ring and the pill take the gem's attribute colour (red Strength, green Dexterity, blue Intelligence); a gem with no icon shows its name.
- The Stats card opens with the ascendancy's face portrait (`portraits.js`, built by `tools/build-portraits.js`), its name and the level. The image is linked from poe2db, never stored; with no portrait the name and level stand alone.
- The passive tree's node list is in three dropdowns (ascendancy notables and keystones open, other notables closed; small ascendancy nodes are not listed), ascendancy then keystones then notables, each nearest to the starting point first. Each node has its poe2db icon (path in `tree.js`, linked not stored) in a round frame ringed orange for a keystone and gold for a notable; the anointed notable carries an "Anointed" pill.
- Check item: the left column is the paste box (with Paste and Clear buttons) and, once pasted, the item drawn as its card; the right column is one verdict card per slot, with the item it replaces and the gain and lose lists. A paste, a drop or the Paste button compares at once; typing alone does not. There is no screenshot reading: that needs image recognition, which would make the app heavy.
- Motion: new content rises in over about 0.3 s (verdict cards stagger, the portrait, the pasted item card, an opened node dropdown); icons grow a few percent on hover; every moving part is switched off by the reduced-motion rule.
- Sizes come from one scale. Font sizes: 10, 11, 12, 13, 14, 16, 18, 20, 24, 28 px. Corner radii: 4, 6, 8, 10, 12 px, or fully round. Gaps, padding and margins: 2, 4, 6, 8, 12, 16, 20, 24 px (32 and 40 where a page needs more air). A new rule uses a value from these lists. Pages share one rhythm: 12 px under a heading, subtitle or stat group, 24 px between columns, and an empty column's hint lines up with the heading beside it.
- The DPS breakdown keeps one rhythm: 24 px between sections, 12 px under a section heading and around an opened row, 8 px between boxes, 12 by 16 px inside a box.
- In a landscape window (from 1200 px) the two columns split 60/40 (active skills first), open or closed; a tall window keeps one column. Inside an opened skill the weapon tables sit side by side (cells tighten when the section is under 900 px), the modifiers take three columns, and the sum and "What to add next" wrap onto one line when there is room.
