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
- While a search reads, the results area shows grey placeholder cards in the shape of a result (`.skel`); matches replace them as they are found, and two stay below the list until the search ends. The pulse stops under reduced motion.
