# SocOS design system: Calm Utility

Two disciplines. **Work screens** (`/sandbox`, `/plan/[id]`, `/app/**`, processes, money, year, email) are linear,
single-column or wide-list layouts on a `paper` canvas. **The landing page** (`/`) is an editorial page on white with
one restrained summary grid ("How it works") and nowhere else.

Tokens live in `tailwind.config.ts`; component classes in `src/app/globals.css`.

## Colour
| Token | Value | Use |
| --- | --- | --- |
| `paper` | `#F9FAFB` | workspace canvas |
| `card` | `#FFFFFF` | reading and form sheets, landing page |
| `line` | `#E5E7EB` | 1px hairlines; the only separator |
| `ink` / `mute` / `faint` | `#111827` / `#4B5563` / `#5F6673` | primary, secondary, labels (all AA on `paper`, `card` and the union tints) |
| `accent` | CSS variable | slate `#111827` by default; `[data-union="imperial"]` navy `#143B6E`; `[data-union="exeter"]` green `#0F5132` |
| `go` | `#065F46` on `#ECFDF5`, border `#A7F3D0` | ready, approved, submitted |
| `warn` | `#92400E` on `#FFFBEB`, border `#FDE68A` | action needed, confirm with your union |
| `stop` | `#991B1B` on `#FEF2F2`, border `#FECACA` | overdue, blocker, form error |

State colours are for real compliance or error state only. Never use them, or the accent, as decoration.
Set `data-union={universityId}` on the root of any view that belongs to one union.

## Shape and depth
- `rounded` 8px for inputs and buttons, `rounded-sheet` 10px for sheets, `rounded-full` for status pills and dots only.
- Three layers: resting surfaces (sheets, row lists, landing cards) carry a soft `--rest` shadow instead of a border; the "Do next" card is raised (`.lift`); drawers float (`shadow-float`). No hard offset shadows.
- Tint marks a region, never state: `--tint` follows the union (navy or green wash, cool grey elsewhere) behind the page top, the summary strip, the open tab panel, landing bands and the drawer header.
- Separate with space and a hairline (`.section`), not a box. One `.sheet` per view at most.

## Type
- Geist for everything; headings 600 weight, `-0.02em` tracking.
- IBM Plex Mono via `.num` / `.figure`, only for GBP amounts, dates, working-day counts and risk scores.
- Scale: `.page-title` 28/32px, section `text-xl`, `.section-title` 18px, body 16px, `.eyebrow` 13px.

## Components
`.btn-primary` (one per view), `.btn-secondary`, `.btn-quiet`; `.field`, `.label`, `.hint`, `.field-error`;
`.tabs` / `.tab` (underline, `aria-selected` or `aria-current`); `.pill`; `.note` (neutral aside);
`.state-go|warn|stop`; `.table` (horizontal hairlines, `px-4 py-3`); `.page`, `.page-task` (46rem), `.lede`, `.link`.

## Rules
- Icons: `lucide-react`, `strokeWidth={1.75}`, `aria-hidden` beside text. No emoji or glyph icons.
- Errors sit under their field with `aria-invalid` and `aria-describedby`.
- Lists and tables stack at 390px; nothing scrolls sideways.
- Copy: plain British English, written like a handbook. No hype words, no jokes on warnings or errors.
- `.tile`, `.card`, `.bento` remain as neutral aliases for Merch Studio; do not use them in new work screens.

## Showing less at once (plan and sandbox)

- **One next action.** The Deadlines tab leads with a single raised "Do next" card. It is the most raised surface on a work screen.
- **Rows, then a drawer.** Submissions and hazards are one-line rows. The detail (why, source, status, owner, notes, draft, scores) opens in `Drawer`: a native modal dialog that slides in from the right, or up from the bottom below 640px, over a blurred scrim (`shadow-float`).
- **Fold what is rarely needed.** Notices and extra union requests use `Disclosure`: a title line that expands. Folded content still prints.
- **Toggle chips** replace the long checkbox list for what an event involves. They are real checkboxes.
- **Motion** is short (200 to 460ms, ease-out) and marks a layer arriving or leaving: the tab underline slides, panels and rows rise in (rows staggered by 45ms), rows lift on hover, the drawer cascades in and fades out. It is off under `prefers-reduced-motion`.
- **Also in motion:** folds animate their height; from 768px the site header stays pinned with a blurred background and the plan tabs pin beneath it; the plan summary shows submissions done as a ring (hidden in print); a row's icon pops to a tick when marked submitted; landing sections slide up on scroll (no fade, so text keeps its contrast) where the browser supports scroll-driven animation.
- **Budget lines** are rows (item, how it is charged, line total); the three fields open in the drawer. **Member FAQ** answers and "Try a member question" fold behind their titles.
