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

- The top bar has the name on the left, the tabs in the middle of the window, and Load build and Settings on the right. The home screen shows Settings too, so the theme and updates can be reached without a build. The page has 20 px at the sides and 12 px at the top.
- Gear has two panels: equipment 320 px and results filling the rest. Stats are on Overview. Each panel scrolls by itself; the page does not.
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
- Hover hints: never a browser `title`. Put the text in `data-n` (templates: `hintAttr(text)`, which also describes it to screen readers) and the shared `#hint` pill shows it on hover and keyboard focus, above the element or below when there is no room, in the element's `--ac` colour (or its ringed picture's) or neutral. A hint of several lines uses the passive tree's hover card instead (dark in both themes): gold title, blue stats (lines starting with a tab), muted notes. A button whose own text already says what it does gets no hint.
- Popovers (Upgrade filters, Load build, better supports, dropdown lists): `--panel`, a 1 px `--line` edge, shadow `0 12px 32px #0008`, opening 4 to 8 px from their button. Outside click and Escape close them; Escape closes the innermost one first.
- Item popups are the one richer hover card, drawn like the game's item box. They show only while the pointer (or keyboard focus) is on the item: the pointer passes through the popup, so it holds no links. On the Gear page a pointed-at row shows a green Upgrade button at its right end (double chevron; on a jewel's small tile only the chevron), and the popup is hidden while the pointer is on it; the whole row does the same on click or Enter. The Overview has no Upgrade button.
- An upgrade's picture shows the same popup (`.peek`), to its right or left, with a red "Corrupted" line when it is.
- Under 821px item popups are a sheet at the bottom, or at the top for items low on the screen.
- Scrollbars are hidden until used: a bar shows while its area scrolls, for a second after, and under the pointer so it can be dragged. Its space is always kept, so nothing shifts. They are 6 px, rounded, with no track, and never touch a card's edge or corners. A bar sits 16 px inside its card with 8 px between it and the content. On Overview, where most lists fit without scrolling, the bar sits in the middle of the card's 16 px margin instead, so the content is the same distance from both edges.
- The settings sheet opens from the right, below the top bar; no close button, click outside closes.
- Pills are for a kind or a state (weapon type, source, verdict), never for decoration.

## Motion

- Motion: new content rises in over about 0.3 s (verdict cards stagger, the portrait, the pasted item card, an opened node dropdown); icons grow a few percent on hover; switching weapon set slides the gold highlight to the new numeral while the weapons come in 12 px from that side and the row colours blend (0.22 s, second row 40 ms later); every moving part is switched off by the reduced-motion rule.
- Popovers and dropdown lists fade and slide 4 px out of their button (0.16 s) and back (0.12 s). Fold-outs grow and shrink over 0.2 s so the rows below glide. Chevrons turn over with them. New ones get this from the shared rules by the `#hint` styles; pseudo-elements need naming in the reduced-motion rule there.
- Only `transform`, `opacity` and colours move; the one exception is a fold-out's height. Hover and hints 0.12 to 0.15 s, everything else under 0.3 s, easing out. The settings sheet takes 0.25 s.

## Loading

- If a correction to Path of Building could not be made at start, a message says the numbers may be off.
- Loading another build, or switching the weapon set, drops suggestions still being worked out for the old one.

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
- A trade-off that costs more than 15% damage, 15% effective HP or 20 resistance (`.hit.big`) is hidden. The line above the cards counts them, with a text button to show or hide them; every new search starts with them hidden.
- A search that stopped early shows a short amber pill beside the slot's heading (`.stopped`), and its tooltip has the full reason. While the trade site's cooldown runs, the pill counts it down live and the Upgrade button becomes the same timer, disabled.

## Overview page

- The first tab and the default view, written for a new player. The "Gear" tab (id `build`) keeps the item list and the Upgrade searches.
- Three columns: Stats (320 px, numbers only), the middle, Skills (360 px: icon, name, DPS, support count; a damage skill with fewer than two supports says so in amber, and a row with damage opens that skill's supports). Under 1100 px they stack.
- Middle, top card "Gear": the worn items laid out like the game's inventory (pictures only; item popup on hover, a click finds upgrades, no button; charms sit centred between the flasks, three to a row, up to six; like Ring 3, a charm slot shows only when something is in it; slots right of the middle open leftward). This card never scrolls, so popups are not cut off. The weapon-set switch sits in the card's heading row, on the right, so the inventory starts right under the heading.
- To the inventory's right, against the card's right edge, the rating list: one bordered card with a 32 px row per slot (name, verdict, item icon inside a radial bar filled to the item's rating out of 100: a rare's share of what a strong rare gives, else 1000/(10+gain score). The bar's colour follows that number alone, red to 33, yellow to 66, green from 67; the verdict word keeps its own colour; an empty slot is 0; no number is shown). From 1101 to 1400 px wide the verdict sits under the name. Pointing at or focusing a row, or a gear row in Next steps, outlines that item in the inventory with the 2 px `--gold` ring a picked slot has; clicking either opens that item's upgrades on the Gear page.
- How an item is rated. A better item is measured with what the character's level can realistically get: each stat at the middle of its best tier reached by that level, a stat's two best tiers and anything the item's base can't roll left out. A rare's ring shows how much of that better item's worth it already has; from 85% it reads Good already, from 70% it is never urgent (Small gain or Room to improve), and the hover says the percentage. Uniques balance both sides: the gain a rare's stats would bring is cut by what would be lost (a granted skill, utility ones included, 40-90% by its share of your damage; each effect line 15%, 7% if a notable or keystone on the passive tree also gives it, nothing once that node is taken; 90% at most; the advice says when an effect is on the tree), and the ring and verdict come from what is left. The advice names what a rare would lose; a granted-skill unique reads Keep (green, like Good already), or Check trade-off when the stat gain is still large; one worn only for its stats is rated like a rare, in the game's order.
- An item that gives a skill warns in the item search with the red `.brk` pill, "Replacing this removes X", before any search. Each listing and each Check an item card repeats it first among its pills, with the skill's damage, or "your main skill. Compared using Y". A pill never repeats what "You lose" lists (damage, resistances, movement speed, life leech); it is only for what is not there, such as "Not enough Int" or "Fire resistance is 70% until you plant Dread Banner". That last one shows when an item leaves a resistance at its cap only while a banner you have to place is up (or further under it), and turns an upgrade into a trade-off.
- An empty slot is a button like a worn one: it opens the search for that slot. Empty weapon slots are not, the search needs a weapon to compare with.
- A slot another item blocks (The Bringer of Rain, Thief's Torment) says "Blocked" in the gear rating, grey with an empty ring and no Upgrade button; its hover names the blocker. An item left in it is drawn grey and faint, an empty one says "Blocked" in its tile. The blocker itself is always "Check trade-off", because the rating does not count the slot it takes.
- What comes off with an item is a red pill on listings and Check an item: "Your body armour comes off", "Your off-hand weapon comes off", "The passives this jewel holds up go too", "Stops Infernal Cry", "Charm slots 4 → 3: 1 charm comes off".
- Stats Path of Building cannot read sit under the gains and losses as "Not counted", in the muted colour: they may be good or bad, so they get no arrow.
- A Smith of Kitava with Smith's Masterwork sees "Good already" and "Only a Normal one can be worn" on the body armour; the hover sends them to sockets and augments.
- The third ring slot (Unfurled Finger) shows once the passive is taken, empty or not. Runes tattooed on the body (Runic Meridians) appear in Next steps as "Helmet tattoo", with no picture.
- The passive tree names what a passive became: an Abyssal Lich sees its own ascendancy names, and a chosen option (Bannerlord of the Karui) replaces the shared name.
- When a support adds the skill that deals the damage (Despair with Doedre's Undoing), the row keeps the gem's name, shows that damage, and its small line starts with the added skill's name. Two skills of the same name: the main one shows its own numbers, any other the strongest.
- Total DPS is the larger of hit damage and damage over time, the same figure poe.ninja shows. A skill Path of Building rates by the use reads "Damage per use" instead, and its row in Skills starts with "Per use". The figure is ours as soon as Path of Building has answered, never the one saved in the code.
- A keystone that comes or goes with an item is a red pill with the others: "Loses Unwavering Stance", "Gains Blood Magic". So is the anointment on a helmet or gloves: "Loses the anointment Killer Instinct".
- The page opens on the weapon set the build was saved with.
- An anointment Path of Building can't measure gets one sentence saying so, above the list. Passive advice that leaves attributes or Spirit short says "Attributes or Spirit fall short".
- The passive tree's Keystones list also holds those from gear, jewels and runes, with a "From Windscream" pill. A passive a timeless jewel changed shows its new name once Path of Building has answered.
- Kalandra's Touch says "Copies your other ring" in place of a gain.
- Next steps, gear: augment rows come first: the item's picture and name, the line "Augment upgrade" and the measured gain, nothing else. The hover starts with "Put in <item>" and lists each augment with what it gives, then "Instead of: Z" with what the old one gave, then that the old one is lost and to check the price. Not clickable. Listings in the item search are always scored with the runes they come with; below "You lose", a full-width "Suggestion" section names the runes to swap for the best ones and lists what that adds.
- Middle, bottom card "Next steps" (scrolls) has three parts. Skill and passive pictures are round with a 2 px ring, as on their own pages (gem attribute colour, gold for a notable, orange for a keystone); stat icons and gear are not. Each step's second line starts with a pill for its kind: Res (red), Passive (gold), Spirit (purple), Supports (neutral); gear rows have their verdict pill instead. After it comes the short text only, such as "2 points"; text too long to sit beside the pill goes below it whole, and never breaks over two lines (`.act`). Stats: cards with a picture on the left (low resistances, also one that reaches 75% only with a banner planted, as "72% without War Banner", while the Stats card keeps the number with the banner; the next three passives with their tree art, and for unused Spirit the Spirit skill most top builds like this one run, with its gem picture; plain "N Spirit unused" when none fits). Gear: rows for items worth replacing, with the item's picture and verdict; Show good gear (or picking a slot in the rating list) adds the rest. Skills: rows for damage skills short of supports, with the gem's picture and the gain, then Spirit skills with the supports worth adding: what the character is short of first (mana for the main skill, life recovery under 2% a second), then damage or effective HP, then the skill's own damage. They share the free Spirit and never suggest more than there is; a needed support that does not fit says how much Spirit to free. In a card 720 px or wider Gear takes a second column beside Stats and Skills, so at 1602x951 a usual list shows whole, without scrolling; narrower, the three stack in that order. A card or row is a line or two and a gain reads "+N% damage" in all three parts; the rest is in its hover hint (the shared `#hint`, so it also shows on keyboard focus), and clicking acts (passive plan, skill supports, gear upgrade).
- Every list is one bordered card with rows split by rules and no gaps between them.
- Rating the gear is the last part of calculating a build: one message ("Calculating with Path of Building…") stays up until the ratings are in. If they have to wait for the trade site, the same message says so with a countdown and the ratings go on by themselves; nothing about it shows in the gear card. What is not ready shows as pulsing grey blocks (`.bone`), while the worn items stay on screen in full (they never fade in) in the shape of the row or card to come, never as text about waiting, and each part (ratings with Gear, Stats, Skills) appears whole, so rows never reorder while you read. The pulse stops under reduced motion.
- An item's picture is its own: a unique by its name, anything else by its base type (`iconFor`, `icons.js`).

## Squire gear

- Shown on the Build page under "Squire", after jewels, only when the build has Summon Squire: six small slots (two weapons, helmet, body armour, gloves, boots), 40 px at most so all six stay on one row. Neither the build code nor Path of Building holds this gear, so each item is pasted and kept on this PC, one set for all builds.
- A slot opens a dialog: paste box, "Wearing" and "New" cards side by side, the current item's stats as tick boxes for a trade search. No damage or upgrade verdict, and the dialog says why.

## Skills page

- A skill with no supports gets "Fill your two empty sockets with" above the single swaps: the pair and its combined gain. Below the list, "Also worth a socket": up to three supports players of the skill use for area, duration or cooldown, without a gain because Path of Building shows none; the hover hint says how many use it. The popover ends by saying support gems are cut from Uncut Support Gems.
- A Spirit skill has the same button. Its popover lists the supports to add, each with its gain, the reason in plain words and the Spirit it uses, then the free Spirit. What Path of Building cannot measure is not offered.

- Two groups only: "Active skills" (left), then "Passive and Spirit skills" (right: those that reserve Spirit). Skills granted by items or the ascendancy sit in whichever fits; there is no group by source. A granted skill carries a neutral "from <item or passive node>" pill after its name; the Squire counts as passive. The Squire's row shows no damage figures and no support button (Path of Building would rate its skill as yours). In a narrow column a long name stays readable and its pills drop to the next line.
- Overview says "N per hit" for the same skills, never a DPS.
- A triggered skill with no rate of its own (Storm Caster, Bloodstalker's dagger) shows damage per hit, marked "Per hit" under its name, with no bar; its support gains are per hit and say so.

- A skill row reads name, DPS with its unit (dropped in the two-column layout), a damage-type bar whose length is that skill's DPS against the strongest one, its supports, and a chevron. Rows that open tint on hover and while open. When most of a skill's damage is over time, a small neutral "DoT" pill sits before the number and there is no bar, because the bar only splits the hit; hovering names the poison, bleeding or ignite and its share. The number is always hits plus damage over time. A minion or companion row shows the minion's own damage, speed and crit, under the name of the beast you tamed; two different companions get a row each. Every row is 64 px with the same columns; a single column of skills is at most 1040 px wide and centred. The bar is 4 px and sits under its number, on a faint 88 px track, so a row reads as three groups (name, DPS, supports) 32 to 40 px apart, down to 16 px in the narrowest two-column window. Support icons are 6 px apart.
- An opened skill shows its numbers as tiles (label over value) in two rows that each fill the width: average hit and damage per hit (physical, elemental in their colours, chaos), then speed, crit chance / multiplier, hit chance, poison, bleeding, ignite or other damage over time per second where the skill has it, and total DPS. Under the tiles, "DPS breakdown", closed until clicked: the sum (average damage × uses per second), how that average comes about (per weapon, one row per damage type read in calculation order: base, converted, with extra, bonuses, hit, crit, enemy takes; the Damage groups carry the same step numbers). Under the sum, "What to add next": one row of small pills (add first, green; then next; skip, muted) with the DPS gain per 10% more and the reason in the tooltip, then one short line on base damage and crit, worked out from the totals shown. The dropdown then reads in two sections: Damage first (the weapon tables, then its modifiers in three columns that follow the step numbers), then Speed and critical hits below. Each line the kind of source as a coloured pill (passive gold, item blue, support green, skill pink), its name and its value. The sum is three large figures, each weapon sits in its own tinted panel, and damage types keep their colours. The breakdown stays quiet: space rather than rules, a dash for zero, short labels, a list longer than six shows its five biggest with an "N more" button, and an item's base type is in its tooltip.
- A round button with the Upgrade double-chevron ("Find better supports") ends a skill's row of support icons, always on the same line, muted until hovered; its name shows in the same pill as a support's, in gold, never a browser tooltip; its recommendations drop down from the button in a popover (closes on outside click, Escape or scroll). The popover is one card: the skill's name, then a row per socket (replace, best swap, also good), rows split by rules rather than boxed. Every gem shows its icon ringed in its attribute colour; costs sit under the name, and a gem in use on another skill is noted in gold.
- Skill and support gems show their poe2db icon in a round frame ringed in the gem's attribute colour (`gemicons.js`, built by `tools/build-gem-icons.js`). The images are linked from poe2db, never stored in the repo; a support gem is its icon alone and shows its name in a pill when hovered or focused; the ring and the pill take the gem's attribute colour (red Strength, green Dexterity, blue Intelligence); a gem with no icon shows its name. A skill gem held by another skill (Summon Squire, Enduring Legacy) sits in the same row at the same 32 px size, its art cut round inside a double ring: 2 px on the art, a gap, then a 1 px outer ring.

## Passive tree page

- A build with no passives says so in place of the tree.

- The buttons are "Plan next points", "Swap points" and "Anointment". The plan is a numbered route of up to about 20 points, each step measured on top of the ones before; picking a step draws the gold path up to it.

- "Your next points, in order" shows each step's points and, below level 75, the level by which you have them. "Further out" under it holds up to three far notables or keystones, unnumbered. The Overview shows the first three steps, the third swapped for the first far one when none is far.
- The passive tree has no colour legend; a node's tooltip names its weapon set.
- The passive tree's node list is in three dropdowns (ascendancy notables and keystones open, other notables closed; small ascendancy nodes are not listed), ascendancy then keystones then notables, each nearest to the starting point first. Each node has its poe2db icon (path in `tree.js`, linked not stored) in a round frame ringed orange for a keystone and gold for a notable; the anointed notable carries an "Anointed" pill.

## Check item page

- Support suggestions that include ancestral spirit echoes read "about +N%", with a hint saying what is assumed.
- "Compare again" shows only once an item is pasted. Editing the text clears the last verdict and says to press it. Class names read as in the game ("Two Hand Mace").
- Check item: the left column is the paste box (with Paste and Clear buttons) and, once pasted, the item drawn as its card; the right column is one verdict card per slot, with the item it replaces and the gain and lose lists. A paste, a drop or the Paste button compares at once; typing alone does not. There is no screenshot reading: that needs image recognition, which would make the app heavy.
- Order of the Equipment list: worn gear, flasks and charms, then Jewels, then what only an ascendancy brings (Coins, Squire).
- Jewels: the ones in allocated tree sockets are listed under Jewels, each clicked for its upgrades (the slot reads "Jewel", not its node number). A pasted jewel gets one verdict card per allocated socket, empty sockets included.
