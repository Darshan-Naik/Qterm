# Design guide

What makes the app one thing. `AGENTS.md` at the repo root holds the rules for code;
this is how it looks, moves and feels. The words for it: calm, sharp, quick.

Paths are under `src/`. Tokens are in `styles/globals.css`.

## Principles

1. **Content is loud, chrome is quiet.** Bars, rows and buttons are grey until
   needed. Colour means something: a project, a state, the one main action.
2. **One way to do each thing.** Before styling something, find what already looks
   like it. A second look for the same idea is a bug.
3. **Nothing jumps.** What appears does so where it was asked for; what loads keeps
   the space it will take. No spinner for what is usually instant.
4. **Answers at once.** The press shows on the press, not when the work is done.
5. **Works by keyboard,** and shows where focus is.

## Type

Only the scale in `globals.css`. Never `text-[…px]`.

| Class | Size | For |
| --- | --- | --- |
| `text-tiny` | 9 | A count in a badge. Nothing one has to read |
| `text-micro` | 10 | Badges, keycaps |
| `text-meta` | 11 | Times, counts, group headings, hints |
| `text-xs` | 12 | Second lines, dense lists, small buttons |
| `text-sm` | 13 | The default: rows, menus, buttons, fields |
| `text-read` | 13.5 | Prose: chat and Markdown |
| `text-base` | 15 | A dialog's or an empty state's title |
| `text-lg` / `text-xl` | 18 / 22 | A page's title / a greeting |

Weights: 400 for text, 500 for labels, 600 for titles. Nothing heavier. Text is
`foreground` or `muted-foreground`; don't fade either below 70%.

Each size brings its line height; add `leading-*` only for what differs.

## Colour

Tokens only, never a palette colour (`text-rose-400`) or a hex value. File type icons
and the notch, which is always black, are the exceptions.

- `bg-hover` under the pointer, `bg-accent` for picked or open.
- `bg-card/40` for cards; group headings are `text-meta font-semibold
  text-muted-foreground`, written as a name is: never in capitals, which would also
  rewrite what the user named.
- `border-border` around what floats, `border-input` around what takes input,
  `border-border/60` for a card or a divider, `border-border/40` between the rows of
  one card.
- `primary` is for the one main action, a picked mark and links.
- A project's, bot's or person's own colour as text goes through `inkOf`
  (`lib/projectColors.ts`), which deepens it on a light theme until it can be read.
  Dots (`ProjectDot`) and fills keep it as it is.
- `destructive` is for what can't be taken back, `status-*` for states, `git-*` for
  what git says of a file, `--diff-*` for rows of a diff.
- Check every theme: Dark, Dark Modern, High Contrast and Light. An extension's theme
  sets the same tokens, so what uses them follows it too.

## Shape and depth

- `rounded-md` for controls and rows, `rounded-lg` for cards and menus, `rounded-xl`
  for dialogs, `rounded-2xl` for the prompt box, `rounded-full` for pills and dots.
  A corner inside another is the smaller one.
- Only what floats has a shadow: `shadow-menu` or `shadow-dialog`.
- A dialog blurs what is behind it. Nothing else blurs the workspace: it is redrawn
  with every frame below it.

## Controls (`components/ui/`)

- One row, one height: 32px (`h-8`) in page toolbars and forms; 28px (`h-7`) for
  actions inside a card's row and in dialog footers.
- `Button`: `sm` 28px, default 32px. Size comes from `size`, never from a class.
  One `default` (filled) per view.
- `IconButton` for any button that is only an icon (`sm` 24px in rows, `md` 28px
  in bars and card rows, `lg` 32px in page toolbars). It brings the tooltip and name.
- `Switch` is on or off at once. `Segmented` (`sm` 26px in settings rows, `md` 32px
  in toolbars) is for two to four short choices; more than that is a menu.
- `Dialog`: always `DialogHeader`, `DialogBody` and `DialogFooter` as they are, with
  `size` for its width. A form around the body and footer is `className="contents"`.
  `ghost` `sm` Cancel, one filled `sm` action on the right. It asks before typed text
  goes; pass `dirty` for what isn't in a text field. One that is mounted only while it
  is open goes inside an `AnimatePresence`, which lets it close before it is gone.
- `DropdownMenu`, `ContextMenu`, `Popover` share `surfaces.ts`; searchable menus
  use `DropdownMenuSearch`. Don't restyle one. What deletes is last, after a
  separator, with `tone="danger"`.
- `confirm()` and `prompt()` (`lib/`) ask a question, never `window.confirm`.
- A tooltip is a `title`; `HintLayer` draws it. A shortcut goes last, in brackets:
  `title="Search (⌘K)"`. `WithTooltip` is the same with the shortcut apart, and takes
  more than text. `data-truncate-title` is for text that may be cut off: it only shows
  while it is.
- `focus-ring`, or `focus-ring-inset` where it would be clipped.
- The main action is the last button on the right, at the bottom, in every dialog,
  card and toast; what steps back is to its left. Never two of them.
- Toasts come in at the bottom right (on a phone under the title bar), above the prompt box where it reaches there
  (`data-composer` marks one). The top right belongs to the title bar.
- `EmptyState` for anything empty: what this is and the one thing to do. `look` is
  `page`, `compact` in a panel, `inline` in a list.
- The interface isn't text to select, and what was written, said or logged is: a place
  that holds such text says `select-text`.
- What loads on first use is a `lazyPart` (`lib/lazyPart.tsx`), warmed once the window is
  idle (`app/lazyParts.ts`), so it never opens on an empty box.
- `FindBar` for finding in a view, `DiskNotice` for text that changed underneath,
  `RelativeTime` for how long ago.

## On a phone (`lib/narrow.ts`)

- The same components, with `narrow:` and `pointer-coarse:` classes. The type scale is one
  step larger and fields are 16px by themselves.
- 40px to hit. Nothing shows only under the pointer, and nothing needs a key: Enter is a
  new line and the button sends.
- A sidebar lies over the one pane and goes once something is picked in it. What is at the
  bottom is in reach of the thumb: the message box and what answers the agent.

## Icons

Lucide, stroke as it ships. 14px (`size-3.5`) in rows, menus and small buttons,
16px (`size-4`) in bars. One icon per idea across the app, and one idea per icon.

## Motion (`lib/motion.ts`)

- `quick` (140ms) for appearing, `move` (220ms) for travelling, `follow` for what
  chases a target. CSS transitions already default to quick.
- Animate `transform` and `opacity`. Height only through `fold` (`Reveal`).
- A list goes to the row the user asked for with `glideToTop` (`lib/glideScroll.ts`).
- Things leave faster than they arrive, or at once.
- Nothing moves forever except what says an agent is at work, and that stops when it
  can't be seen.
- Everything honours the Motion setting: `html[data-motion]` and `--motion-scale`.

## Words

One short line, in sentence case. Say "the agent", never a vendor's name. Verbs on
buttons ("Archive session", not "OK"). No trailing "…" on menu items or commands; keep
it for work under way ("Saving…"). No em dashes. Times are 12-hour, through
`lib/formatTime.ts`.
