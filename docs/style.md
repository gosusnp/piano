# Styling

Plain CSS in `assets/style.css`. No build step. Dark UI; the sheet-music pane is the only light surface.

## Rule

Never hard-code a size, spacing, radius, colour or shadow in a rule. Use a token from `:root`. Add a token only if nothing fits.

## Tokens

| Token | Value | Use |
|---|---|---|
| `--bg` `--panel` `--line` | `#0b0d12` `#141821` `#262c3a` | page, bars/panels, 1 px dividers |
| `--text` `--dim` | `#e6e9f0` `#8b93a7` | primary, secondary text |
| `--accent` | `#4cc9f0` | selected state, primary button, focus ring |
| `--accent-soft` `--on-accent` | blue 16 % · `#04121a` | selected background · text on filled accent |
| `--surface` `--surface-hover` | `#1c2230` `#252d40` | control background, hover |
| `--row-hover` `--row-active` | `#1f2636` `#1b2740` | list rows (time sheet, solo track) |
| `--ctl-h` `--ctl-px` | 32 / 10 px | height and side padding of every control |
| `--r` `--r-lg` | 6 / 10 px | controls and rows · popovers and overlays |
| `--pad-x` `--pad-y` | 14 / 8 px | edge padding of bars, panels, popovers |
| `--gap` | 6 px | space between controls |
| `--sp-1` `--sp-2` | 4 / 8 px | small insets inside rows, chips, rail |
| `--fs` `--fs-sm` `--fs-lg` | 14 / 12 / 16 px | body · labels, status, hints · title, icons |
| `--shadow-pop` | shadow | floating surfaces |
| `--z-handle` `--z-scrim` `--z-drawer` `--z-pop` `--z-toast` | 3 / 25 / 30 / 40 / 60 | the only stacking layers; no raw `z-index` numbers |
| `--ok` `--bad` `--warn` | `#5dffa0` `#ff5d6c` `#ffb347` | right note, wrong note, hints |
| `--danger-bg` `--danger-line` | dark red | error message |
| `--track-1`…`--track-8` | note colours | cycled by track index |
| `--key-white` `--key-black` `--key-edge` `--key-label` `--timeline-bg` | greys | keyboard and timeline canvases |
| `--paper`, `--paper-*`, `--playhead` | cream palette, red | sheet-music pane (the one light surface) |

Compact screens (see below) change tokens (`--ctl-h` 30, `--ctl-px` 8, `--pad-x` 10); at ≤ 480 px `--pad-x` 8 and `--gap` 4. Do not override individual rules for them.

## Canvas colours

The canvases (waterfall, keyboard, timeline, sheet overlay) read their colours from these tokens via `assets/js/theme.js` (`Theme.ok`, `Theme.tracks`, …). Change a colour in `:root`, not in JS. Translucent white/black overlays and the sheet overlay's hit/pulse colours stay in the drawing code.

## Floating surfaces

Header popover, compact settings sheet, update prompt and Open menu share one rule (`--panel`, 1 px `--line`, `--shadow-pop`). Geometry is per element; the look is not.

## Controls

One size for all buttons, dropdowns, icon buttons and segments. No "small" variant.

| Look | Class | Used for |
|---|---|---|
| Default | `button`, `.btn` (also `label.btn`) | everything |
| Primary (filled) | `.primary` | Play, update Reload only |
| Selected / on | `.on` (with `.tgl`), `.cur`, `.seg button.on`, `.solo` | toggles, view switch, current beat, solo |
| Icon | `.iconbtn` | square, `--ctl-h` wide |

- Selected = `--accent-soft` fill, `--accent` border and text. No weight change, so widths don't shift.
- Disabled: 40 % opacity. Focus: 2 px `--accent` outline.
- Toggling `.on` on a button must never change its size.

## Icons

- Flat SVG in `currentColor`, defined once in `assets/js/icons.js`. Never use Unicode symbols or emoji as icons: Android and iOS draw many of them as colour emoji.
- Markup: `<span class="ic" data-icon="play"></span>` (add `sm` for 14 px). From code: `Icons.html(name)` / `Icons.set(el, name)`. New icon: add it to the map, nothing else.
- Size comes from CSS (`.ic svg`: 18 px, `.sm` 14 px, 16 px in the transport). Icon-only buttons need an `aria-label`.

## Layout

- `body` is a grid: header · main · footer, `100dvh`, never scrolls.
- Header and the bottom control bar share `--pad-x`, `--pad-y`, `--gap`, so left and right edges line up.
- Header holds the Open menu (Demo song, File), song name, volume (mute icon + slider), ⚙, ⛶. Everything else is in the ⚙ popover: one item per line, label left, control right.
- Bottom bar (`.controls`) is one row: transport, Wait (with the step counter), speed, then the view icons and the time at the right end. The bar/beat/tempo text is the tooltip on the time.
  - Stage ≤ 1240 px (container query on `.stage`): button labels collapse to icons.
  - Stage ≤ 900 px: the speed slider and separators go; −/+ and the preset list remain. The row wraps to a second row only when it must (phones, ~780 px stage).
- Compact layout: `(max-width: 860px), (max-height: 520px)`. Keep in sync with `NARROW` in `assets/js/app.js`. The sidebar becomes a drawer; the ⚙ popover is full width.

## Adding UI

1. Use an existing element and class. Don't invent a button style.
2. Spacing from `--pad-*`, `--gap`, `--sp-*`. Text size from `--fs*`.
3. Selected state = `.on`.
4. Check at 1280 px and 390 px wide. Transport must stay one row at 1280 px (sidebar open).
5. `make test`.
