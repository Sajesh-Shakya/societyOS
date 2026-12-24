# Design

Light bento grid. Tokens live in `tailwind.config.ts`; component classes in `src/app/globals.css`.

## Colour

- Ground `paper` #f1f2f6, tiles `card` #ffffff, text `ink` #12131c, secondary text `mute` #555a6b.
- One action colour: `accent` #2c3fe0 (buttons, links, focus ring).
- Tile fills each mean one thing: `tile-lime` ready, `tile-lilac` information, `tile-peach` needs action, `tile-sky` where to file or what happens next. `tile-ink` is reserved for the worked example.
- Status keeps `go`, `warn`, `stop` with their soft backgrounds.

## Type

- Bricolage Grotesque (`font-display`) for headings and figures; Geist (`font-sans`) for everything else.
- `.page-title` for the one h1 on a page, `.tile-title` for tile headings, `.figure` for the number a tile exists to show.

## Layout

- `.page` sets the 76rem column. `.bento` is the grid; `.tile` is a 20px-radius borderless white block.
- Do not nest tiles. Inside a tile, group with `bg-paper rounded-2xl` or a divider.
- Long pages split by job: the plan uses tabs (all panels still print), processes use search and area chips.

## Controls

- Buttons and chips are pills, 44px minimum height. Fields are 12px-radius with a visible border.
- `.chip` / `.chip-on` for filters and tabs.

## Signature

`DeadlineRunway`: a strip from today to the event day with each submission's last safe day marked. Used on the landing example and the plan overview.
