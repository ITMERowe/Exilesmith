# Exilesmith design

Every UI rule lives in this file. Read it before any UI work. Update it in the same change whenever a rule, size or colour changes, and never add a one-off that breaks a rule here: change the rule or follow it. All styles are in the `<style>` of `web/build-viewer.html`.

## Themes and colour

| Theme | Where | Notes |
|---|---|---|
| Dark | base rules in `web/build-viewer.html` | default |
| Light | `html[data-theme=light]` in the same `<style>` | neutral greys after YouTube's light mode, no beige: white panels on a #f2f2f2 page, #0f0f0f text, #606060 secondary, borderless #f2f2f2 buttons, and a solid black chip for the selected tab, weapon set or toggle. Item rows have a bright fill and line per rarity (near the game's own: lemon rare, copper unique, periwinkle magic) under dark text of the same hue; verdicts, elements, weapons and rarities each have their own light value (never a filter over the dark one). Text at least 4.5:1 |

| Token | Use | Dark | Light |
|---|---|---|---|
| `--bg` | page | #111110 | #f2f2f2 |
| `--panel` | cards, popovers, dropdown lists | #191918 | #fff |
| `--panel-2` | buttons, hover and selected fills | #212120 | #f2f2f2 |
| `--line` | card edges, dividers | #31302e | #d9d9d9 |
| `--line-hi` | inputs, scrollbars, controls | #53504b | #8a8a8a |
| `--text` / `--muted` | main / secondary text | #e7e5e0 / #a5a29a | #0f0f0f / #606060 |
| `--gold` | focus, hover edge, selected | #e9e2d0 | #0f0f0f |
| `--accent` | primary button, red | #a3272b | same |

- A theme changes the skin only. Same layout, same element positions and sizes as Dark.
- Use a token, never a raw hex, for surfaces, lines and text. A coloured value (rarity, verdict, element, weapon, attribute) needs its own light value.
- Colour has one meaning each: rarity on items; green, amber, red for verdicts; red Strength, green Dexterity, blue Intelligence on gems; the five damage types on damage numbers and bars. Never colour for decoration, and never colour alone: a word or a number says the same thing.
- Text contrast is at least 4.5:1, including grey text, on the surface it really sits on. Keyboard focus stays visible.
- Item popups and the passive tree keep a dark ground in both themes, because the game's colours need it.
- Icons sit on a transparent background (`icon-ui.png`, `icon-light.png`).
- No game art, textures or logos in the repo. Everything is drawn here (CSS and inline SVG).

## Type

- Font sizes: 10, 11, 12, 13, 14, 16, 18, 20, 24, 28 px, nothing between. Panel heading 18, section heading 14, body and controls 13 to 14, secondary lines 12, small pills 10 to 11.
- Weights: 400 for text, 600 for headings, names, values and buttons. No uppercase labels and no letter-spacing.
- Numbers that line up or change use `font-variant-numeric:tabular-nums` and align right.

## Spacing and sizes

- Gaps, padding and margins: 2, 4, 6, 8, 12, 16, 20, 24 px (32 and 40 where a page needs more air). A new rule uses a value from this list.
- Corner radii: 4, 6, 8, 10, 12 px, or fully round. Panels 12, controls and popovers 8, rows inside a list or dropdown 6, pills round.
- A panel has 16 px padding, and content that does not scroll is the same distance from both edges.
- 12 px under a heading, subtitle or stat group; 24 px between columns inside a panel; 16 px between panels; 12 px between result cards; 8 px between related controls. An empty column's hint lines up with the heading beside it.
- Buttons, inputs, dropdowns and tabs are 36 px high (`--h`); equipment rows 42 px; skill rows 64 px; dropdown rows 32 px.
- Content in a row is centred vertically. Things of the same kind share the same columns from row to row.
- The DPS breakdown keeps one rhythm: 24 px between sections, 12 px under a section heading and around an opened row, 8 px between boxes, 12 by 16 px inside a box.

## Layout

- The top bar has the name on the left, the tabs in the middle of the window, and Load build and Settings on the right. The page has 20 px at the sides and 12 px at the top.
- Build has three panels: equipment 320 px, results filling the rest, stats 320 px. Each panel scrolls by itself; the page does not.
- Check item has a left column of at most 440 px and the verdicts beside it.
- At 1100 px and below the panels stack in one column and the page scrolls.
- Use the width: spread content sideways before it scrolls down. When space runs out, shrink gaps and text first, then restack; never let elements overlap, squash or clip.
- Check every layout change at 800, 1050, 1220, 1602x951 and 1872x1080, in both themes.
- In the app, a window narrower than 1280 px zooms the whole interface down with it (to 65%, and the window stops narrowing at 832 px) so layouts keep their shape; a browser tab does not.
- In a landscape window (from 1200 px) the two columns split 60/40 (active skills first), open or closed; a tall window keeps one column. Inside an opened skill the weapon tables sit side by side (cells tighten when the section is under 900 px), the modifiers take three columns, and "What to add next" always sits below the sum, at every width. The two columns fill the panel up to 1848 px, a 1920 px window.

## Shared controls

Use these. Do not make a second version of any of them, and never leave a browser default visible.

- Buttons: primary is the red accent, one per area; the rest are `--panel-2`. Text is the action ("Load build", "Upgrade", "Search").
- Dropdowns are real `<select>`s styled with `appearance:base-select`: the field looks like the inputs, the list is a card like the popovers, with a tick on the chosen row. A new `<select>` gets this by itself.
- Fold-outs (`<details>`) show a chevron that points down when closed and up when open, never the browser's triangle. The same chevron marks dropdowns and skill rows.
- Hover hints: never a browser `title`. Put the text in `data-n` (templates: `hintAttr(text)`, which also describes it to screen readers) and the shared `#hint` pill shows it on hover and keyboard focus, above the element or below when there is no room, in the element's `--ac` colour or neutral. A button whose own text already says what it does gets no hint.
- Popovers (Upgrade filters, Load build, better supports, dropdown lists): `--panel`, a 1 px `--line` edge, shadow `0 12px 32px #0008`, opening 4 to 8 px from their button. Outside click and Escape close them; Escape closes the innermost one first.
- Item popups are the one richer hover card, drawn like the game's item box. They show for the item, not while the pointer is on its Upgrade button.
- Item popups can be hovered and tabbed into so their links work. Under 821px they are a sheet at the bottom, or at the top for items low on the screen.
- Scrollbars are hidden until used: a bar shows while its area scrolls, for a second after, and under the pointer so it can be dragged. Its space is always kept, so nothing shifts. They are 6 px, rounded, with no track, and never touch a card's edge or corners. A bar sits 16 px inside its card with 8 px between it and the content.
- The settings sheet opens from the right, below the top bar; no close button, click outside closes.
- Pills are for a kind or a state (weapon type, source, verdict), never for decoration.

## Motion

- Motion: new content rises in over about 0.3 s (verdict cards stagger, the portrait, the pasted item card, an opened node dropdown); icons grow a few percent on hover; switching weapon set slides the gold highlight to the new numeral while the weapons come in 12 px from that side and the row colours blend (0.22 s, second row 40 ms later); every moving part is switched off by the reduced-motion rule.
- Popovers and dropdown lists fade and slide 4 px out of their button (0.16 s) and back (0.12 s). Fold-outs grow and shrink over 0.2 s so the rows below glide. Chevrons turn over with them. New ones get this from the shared rules by the `#hint` styles; pseudo-elements need naming in the reduced-motion rule there.
- Only `transform`, `opacity` and colours move; the one exception is a fold-out's height. Hover and hints 0.12 to 0.15 s, everything else under 0.3 s, easing out. The settings sheet takes 0.25 s.

## Loading

- While a search reads, the results area shows grey placeholder cards in the shape of a result (`.skel`); matches replace them as they are found, and one full row of them, as many as the width fits, stays below the list until the search ends. The pulse stops under reduced motion.
- While Path of Building calculates a newly loaded build, each skill that will get numbers is its own real row with grey blocks over the icon, name, damage and supports (`.sk.wait`), so nothing moves size when they arrive; rows already final, such as spirit skills, show at once. A row that is waiting cannot be opened.

## Updater window
- `src/updater.html` opens first on every start and matches the installer (`installer/Setup.cs`): 360 x 436, always dark, same logo, heading and message places, so an update looks like one window. Change both together.
- The hammer runs while it checks, downloads and loads. When the app is ready the two spikes drop in, then the app opens. With an update the hammer carries on into the installer.
- One heading, one line of text only while downloading, one bar. Skip shows only while downloading. With reduced motion the finished logo stands still.

## Wording

- Short, plain and in sentence case. A label says what the thing is; no line explains what is already visible (no "green means better").
- An error or an empty state says what happened and what to do next. Internal names and Path of Building's raw lines are never shown.

## Build page

- The Stats heading and portrait stay in place; only the numbers under them scroll.
- The Stats card opens with the ascendancy's face portrait (`portraits.js`, built by `tools/build-portraits.js`), its name and the level. The image is linked from poe2db, never stored; with no portrait the name and level stand alone.
- Result cards are dealt left to right, then top to bottom, best first; each stacks right under the one above it, so a tall card leaves no gap in its neighbours.
- A result card's border takes its verdict colour: green upgrade or small upgrade, amber trade-off, red for a downgrade or a loss; "No real change" stays neutral.
- A search that stopped early shows a short amber pill beside the slot's heading (`.stopped`), and its tooltip has the full reason. While the trade site's cooldown runs, the pill counts it down live and the Upgrade button becomes the same timer, disabled.
- Gear rating: a plain "Rate gear" button beside the Equipment heading (only with a build loaded) fills the middle panel with one card per slot, biggest gain first: slot, a verdict pill (Empty or Upgrade first red, Worth upgrading amber, Small gain neutral, Good already green), the damage, effective HP and resistance it could gain, the stats to look for and the ones they replace, and a plain Upgrade button that opens that slot's search. Cards appear as each slot is rated.

## Squire gear

- Shown on the Build page under "Squire", after jewels, only when the build has Summon Squire: six small slots (two weapons, helmet, body armour, gloves, boots). Neither the build code nor Path of Building holds this gear, so each item is pasted and kept on this PC, one set for all builds.
- A slot opens a dialog: paste box, "Wearing" and "New" cards side by side, the current item's stats as tick boxes for a trade search. No damage or upgrade verdict, and the dialog says why.

## Skills page

- Two groups only: "Active skills" (left), then "Passive and Spirit skills" (right: those that reserve Spirit). Skills granted by items or the ascendancy sit in whichever fits; there is no group by source. A granted skill carries a neutral "from <item or passive node>" pill after its name; the Squire counts as passive. The Squire's row shows no damage figures and no support button (Path of Building would rate its skill as yours). In a narrow column a long name stays readable and its pills drop to the next line.
- A triggered skill with no rate of its own (Storm Caster, Bloodstalker's dagger) shows damage per hit, marked "Per hit" under its name, with no bar; its support gains are per hit and say so.

- A skill row reads name, DPS with its unit (dropped in the two-column layout), a damage-type bar whose length is that skill's DPS against the strongest one, its supports, and a chevron. Rows that open tint on hover and while open. Every row is 64 px with the same columns; a single column of skills is at most 1040 px wide and centred. The bar is 4 px and sits under its number, on a faint 88 px track, so a row reads as three groups (name, DPS, supports) 32 to 40 px apart, down to 16 px in the narrowest two-column window. Support icons are 6 px apart.
- An opened skill shows its numbers as tiles (label over value) in two rows that each fill the width: average hit and damage per hit (physical, elemental in their colours, chaos), then speed, crit chance / multiplier, hit chance and total DPS. Under the tiles, "DPS breakdown", closed until clicked: the sum (average damage × uses per second), how that average comes about (per weapon, one row per damage type read in calculation order: base, converted, with extra, bonuses, hit, crit, enemy takes; the Damage groups carry the same step numbers). Under the sum, "What to add next": one row of small pills (add first, green; then next; skip, muted) with the DPS gain per 10% more and the reason in the tooltip, then one short line on base damage and crit, worked out from the totals shown. The dropdown then reads in two sections: Damage first (the weapon tables, then its modifiers in three columns that follow the step numbers), then Speed and critical hits below. Each line the kind of source as a coloured pill (passive gold, item blue, support green, skill pink), its name and its value. The sum is three large figures, each weapon sits in its own tinted panel, and damage types keep their colours. The breakdown stays quiet: space rather than rules, a dash for zero, short labels, a list longer than six shows its five biggest with an "N more" button, and an item's base type is in its tooltip.
- A round button with the Upgrade double-chevron ("Find better supports") ends a skill's row of support icons, always on the same line, muted until hovered; its name shows in the same pill as a support's, in gold, never a browser tooltip; its recommendations drop down from the button in a popover (closes on outside click, Escape or scroll). The popover is one card: the skill's name, then a row per socket (replace, best swap, also good), rows split by rules rather than boxed. Every gem shows its icon ringed in its attribute colour; costs sit under the name, and a gem in use on another skill is noted in gold.
- Skill and support gems show their poe2db icon in a round frame ringed in the gem's attribute colour (`gemicons.js`, built by `tools/build-gem-icons.js`). The images are linked from poe2db, never stored in the repo; a support gem is its icon alone and shows its name in a pill when hovered or focused; the ring and the pill take the gem's attribute colour (red Strength, green Dexterity, blue Intelligence); a gem with no icon shows its name.

## Passive tree page

- The passive tree has no colour legend; a node's tooltip names its weapon set.
- The passive tree's node list is in three dropdowns (ascendancy notables and keystones open, other notables closed; small ascendancy nodes are not listed), ascendancy then keystones then notables, each nearest to the starting point first. Each node has its poe2db icon (path in `tree.js`, linked not stored) in a round frame ringed orange for a keystone and gold for a notable; the anointed notable carries an "Anointed" pill.

## Check item page

- Support suggestions that include ancestral spirit echoes read "about +N%", with a hint saying what is assumed.
- Check item: the left column is the paste box (with Paste and Clear buttons) and, once pasted, the item drawn as its card; the right column is one verdict card per slot, with the item it replaces and the gain and lose lists. A paste, a drop or the Paste button compares at once; typing alone does not. There is no screenshot reading: that needs image recognition, which would make the app heavy.
- Jewels: the ones in allocated tree sockets are listed under Jewels, each with its own Upgrade button (the slot reads "Jewel", not its node number). A pasted jewel gets one verdict card per allocated socket, empty sockets included.
