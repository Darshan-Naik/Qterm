# Building an app extension

An app extension is a folder with a `qterm-extension.json` manifest. It adds to the
app itself. It is not an agent plugin (what an agent CLI loads), not a
browser extension and not an editor extension. If the request was only "build
an extension" and nothing in it says which kind, and the project being worked in
could plausibly want a Chrome or VS Code one, ask before starting.

An extension has up to three kinds of parts:

- **Declarations** in the manifest: themes, stylesheets, images. No code runs.
- **Pages**: HTML files drawn in sandboxed frames (title-bar or bottom-bar popover, sidebar,
  tab, window, chat block, chat timeline). They load `/__sdk.js` and talk to
  the app through `window.qterm`.
- **A background script** (`main`): one ES module run in a Node process of its
  own while the extension is on. It answers commands and agent tools, listens to
  events and serves its pages.

A working starter with every common part is in the folder `app_extension_guide`
returns as `starterDir`. Copy it and cut it down rather than starting from
nothing. Parts of the app are extensions too, in `apps/extensions/` of its
source, and are short, real examples: `system-usage/` and `agent-activity/` (a
background script driving a title-bar chip) and `pull-requests/` (a sidebar tab
with no script at all, caching its last answer in storage).

## Workflow

1. Copy `starterDir` to a folder of the user's choosing and edit it. Give it a
   new `id`.
2. `app_extension_validate { path }` checks the manifest and that every file it
   names exists. Fix what it reports, `warnings` too: those parts are left out.
3. `app_extension_install { path, link: true }` installs the folder in place, so
   edits are picked up without reinstalling. **The app asks the user to
   confirm**, listing the capabilities; tell them to expect the dialog.
4. Edit, then `app_extension_reload { id }`. A reload re-reads the manifest,
   restarts the background script and reloads open pages.
5. `app_extension_logs { id }`: what the script printed (`console.log`,
   `qterm.log`) and any error loading it. Read it after every reload.
6. `app_extension_list` shows what is installed, what each was granted,
   whether a manifest now asks for more than the user agreed to, and what the
   catalog offers (`app_extension_install { catalog: "<folder>" }`).

Adding a capability or a background script to an installed extension does not
take effect until the user approves it in Settings → Extensions. Say so when
you add one.

To hand an extension to someone else, zip the folder (manifest at the top level,
or inside one top-level folder): `cd <extension> && zip -r ../<id>.zip .`. It
installs from Settings → Extensions (zip, folder, linked folder or URL), from
`app_extension_install { path | url }`, or from a link:
`qterm://extension/install?url=https://…/extension.zip`. A GitHub repository URL
works as the `url` too. One in the catalog is shared as `qterm://extension/<id>`,
which opens it on the Extensions page (its details have Copy link).

## Manifest

```json
{
  "manifestVersion": 1,
  "id": "my-extension",
  "name": "My Extension",
  "version": "0.1.0",
  "description": "One line.",
  "author": "…",
  "homepage": "https://…",
  "screenshots": ["screenshots/panel.png"],
  "main": "main.mjs",
  "capabilities": ["workspace:read"],
  "contributes": {}
}
```

- `id`: 2–48 lowercase letters, digits and dashes. Ids of contributions
  (`commands[].id`, `panels[].id`, …) may hold letters, digits, `.`, `-`, `_`.
- Every file path is relative to the extension's folder and must stay inside it.
- `icon` anywhere is a Lucide icon name (`"sparkles"`, `"layout-dashboard"`)
  or an image file in the extension (`"icon.svg"`).
- `screenshots` (optional, up to 8 `.png`/`.jpg`/`.gif`/`.webp`/`.avif` files)
  show on the Extensions page for an extension in the catalog
  (`apps/extensions/` in the app's repo); the first is the card's cover. So
  does a `README.md` in its folder.
- `main` is optional. Use `.mjs` (or a `package.json` with `"type":"module"`).
  It runs in the Node on the user's PATH, so one is needed.
  There is no bundler and no `npm install` step: ship plain files, and vendor
  any dependency into the folder.

### Capabilities

Ask for the fewest that do the job; the user sees the list when installing.

| Capability | Allows |
| --- | --- |
| `workspace:read` | `workspace.active`, `projects.list`, `sessions.list/get`, `agents.list`, `activity.get`, `ui.revealSession`; session, project, activity and agent events |
| `sessions:control` | `sessions.create`, `sessions.prompt`, `sessions.interrupt`, `sessions.archive/remove/reset` |
| `connectors:read` | `connectors.status` |
| `chat:read` | `chat.get`; `chat.item` and `chat.removed` events |
| `bots:read` | `bots.list`; `bot.job` events |
| `bots:control` | `bots.express` |
| `pullRequests:read` | `pullRequests.list/forBranch/forCommit/linked/open` |
| `git:read` | `git.status`, `git.branches`, `git.blame`, `git.commit` |
| `files:read` | `files.list`, `files.read` (inside a project's folder) |
| `files:write` | `files.write` |
| `terminals:read` | `terminals.list`, `terminals.read`, `terminals.focused`; terminal events |
| `terminals:control` | `terminals.create`, `terminals.write`, `terminals.interrupt` |
| `usage:read` | `usage.report` |
| `system:control` | `keepAwake.set` |
| `notifications` | `notifications.show` |
| `clipboard` | `clipboard.readText`, `clipboard.writeText` |
| `shell:open` | `shell.openExternal` (http/https only) |
| `system:read` | `system.usage`, `keepAwake.get`; `keepAwake.changed` |
| `network` | lets the extension's pages `fetch` and load remote resources |
| `agent:tools` | `contributes.tools` |

Needing no capability: the extension's own storage and settings, `ui.*` except
`ui.revealSession`, its own commands, `app.info` and `worker.request`. A
capability this app doesn't know is left out with a warning.

Pages without `network` can load only the extension's own files. The background
script is a Node process and is not held by that rule, which is why the user
is asked separately before one runs.

## Contributions (`contributes`)

### `themes`

```json
{ "id": "dusk", "label": "Dusk", "base": "dark",
  "colors": { "background": "oklch(0.17 0.03 285)", "primary": "oklch(0.74 0.16 320)",
              "chat-user": "oklch(0.24 0.05 300)" },
  "terminal": { "background": "#15121f", "cursor": "#e58be0" },
  "fonts": { "sans": "'Dusk Sans', system-ui, sans-serif", "mono": "Menlo, monospace",
             "terminal": "Menlo, monospace",
             "faces": [{ "family": "Dusk Sans", "file": "fonts/dusk.woff2", "weight": "100 900" }] },
  "radius": "0.4rem",
  "style": "dusk.css",
  "editor": "dusk-color-theme.json" }
```

A theme restyles a built-in one. `base` is `dark`, `modern-dark`,
`high-contrast` or `light`; everything not overridden comes from it.
`colors` keys are the app's tokens without the leading dashes:

`background` `foreground` `card` `card-foreground` `popover`
`popover-foreground` `primary` `primary-foreground` `secondary`
`secondary-foreground` `muted` `muted-foreground` `accent` `accent-foreground`
`destructive` `border` `input` `ring` `rail` `titlebar` `panel` `sidebar`
`sidebar-foreground` `sidebar-accent` `sidebar-accent-foreground`
`sidebar-border` `status-idle` `status-running` `status-waiting` `status-error`
`status-success`

and the chat's own: `chat` (the conversation's background), `chat-user` and
`chat-user-foreground` (the user's messages), `chat-assistant` (replies, which
it draws as cards) and `composer` (the input).

- `terminal` overrides entries of the terminal palette (`background`,
  `foreground`, `cursor`, `selectionBackground`, `black` … `brightWhite`).
- `fonts`: `sans` (the interface), `mono` (code), `terminal`. Each is a CSS
  font stack: an installed font, "JetBrains Mono" or "IBM Plex Sans" (the app
  ships both), or one `faces` loads from a `.woff2`, `.woff`, `.ttf` or `.otf`
  in the extension (`{ family, file, weight?, style? }`).

Every field but `id` and `label` is optional: a theme can change two colours,
or only the fonts. Picking it replaces the user's theme, though; for something
that should hold under any theme, use `fonts` or `styles` below.
- `radius`: the base corner radius (`"0.6rem"` is the default).
- `style`: a stylesheet on only while this theme is, in every window. Write it
  like a `styles` sheet (below); `url()` in it is relative to the file.
- `editor`: a VS Code colour theme file (`colors` and `tokenColors`) for the
  code editor and code in chat. Any VS Code theme's JSON works as it is; only
  its editor colours are read. Strict JSON, no comments. Without one, code
  keeps the base theme's colours.
- `iconTheme`: optional `id` of an entry in this extension's `contributes.iconThemes`
  to activate together with the colour theme. The user can still pick any other
  file icon theme independently afterward.

The user picks the theme in Settings → Appearance; a command with
`"open": "theme:<id>"` or `qterm.ui.setTheme({ theme: "<id>" })` applies it.

### `iconThemes`

```json
"iconThemes": [
  { "id": "line", "label": "Line icons", "path": "line.json", "icons": "line-svgs.json" }
]
```

File and folder icons for the file tree, git panel, diffs and quick open. An
extension can contribute only `iconThemes`, only `themes`, or both.

- `path`: a VS Code icon-theme JSON file (`file`, `folder`, `folderExpanded`,
  `fileNames`, `fileExtensions`, `folderNames`, `folderNamesExpanded`, plus
  optional `light` and `highContrast` overrides). With `iconDefinitions`, each
  `iconPath` is resolved relative to `path` inside the extension.
- `icons`: optional `{ "<iconName>": "<svg ...>" }` JSON bundle so large packs
  stay well under the 400-file catalog limit.

The user picks the icon theme in Settings → Appearance → File icons, there while
an extension offers one; a command with `"open": "iconTheme:<id>"` applies it.
While the extension is off the app's own icons are drawn.

### `fonts`

```json
"fonts": { "sans": "'Dusk Sans', system-ui, sans-serif", "terminal": "Menlo, monospace",
           "faces": [{ "family": "Dusk Sans", "file": "fonts/dusk.woff2" }] }
```

Fonts on while the extension is, under whichever theme is picked: `sans`
(the interface), `mono` (code), `terminal`. A theme that sets its own fonts
wins over these.

### `styles`

```json
"styles": [{ "file": "style.css", "windows": ["app", "panel"] }]
```

A stylesheet added to the app's own windows. `windows` holds any of `app`
(main window), `panel` (a tab popped out), `overlay` (bot bubbles),
`quick-entry`; leave it out for all. Write selectors against these hooks, not
against class names, which change between versions:

| Hook | On |
| --- | --- |
| `html[data-window="app\|panel\|overlay\|quick-entry"]` | each window |
| `html.dark` | any dark theme; also `html.theme-modern-dark` and `html.theme-high-contrast` on those two |
| `[data-region="titlebar\|bottombar\|left-sidebar\|right-sidebar\|workspace"]` | the shell |
| `[data-chat="panel"][data-session-id="…"]` | a conversation |
| `[data-chat="composer"]` | its input |
| `[data-chat-message="user\|assistant"]` | a message |
| `[data-bot-state="…"]` | a bot's face (pose or mood name, `portrait` at rest in a list) |
| `[data-orb-state="…"]` | an agent's activity, by state, however it is drawn |
| `[data-extension-item]`, `[data-extension-section]`, `[data-extension-block]`, `[data-extension-action]`, `[data-extension-timeline]` | extension-drawn parts |

Use the tokens (`var(--primary)`, `var(--border)`) so every theme keeps
working. A stylesheet does not reach inside extension pages.

### `commands`

```json
{ "id": "open-board", "title": "My Extension: Open board", "icon": "layout-dashboard",
  "keybinding": "Mod+Alt+9", "open": "panel:board" }
```

Listed in the command palette and, with a `keybinding`, on the Shortcuts page.
`Mod` is ⌘. An extension cannot take a shortcut the app already uses.

- With `open` (`panel:<id>`, `dialog:<id>`, `window:<id>`, `sidebar:<id>`,
  `theme:<id>` or `iconTheme:<id>`) the command needs no script.
- Without it, the background script answers:
  `qterm.commands.register(id, handler)`. A string the handler returns is
  shown as a toast.

### `titleBar`

```json
{ "id": "status", "title": "My Extension", "icon": "sparkles",
  "entry": "views/popover.html", "width": 280, "height": 140 }
```

A button at the right of the title bar. Give it `command` (runs it) or `entry`
(opens that page under the button). `qterm.ui.setBadge({ item: "status",
text: "3" })` puts a small count on its corner. `qterm.ui.setLabel({ item:
"status", text: "12% · 9 GB", tone? })` puts text beside the icon, turning the
button into a chip; `tone` is `warning`, `error`, `success` or `running`.
`segments: [{ text, tone }]` in place of `text` shows several, each behind a
dot of its own tone. An empty `text` clears either. `"hidden": true` on the
item keeps it off the bar until `qterm.ui.setVisible({ item, visible })`,
for a button that only has something to say some of the time, and
`qterm.ui.closePopover({ item })` closes its page once the page has done
what was asked.

### `bottomBar`

```json
{ "id": "sessions", "title": "Count sessions", "icon": "activity", "command": "count-sessions", "align": "left" }
```

A bar along the bottom of the window. Items are the same
as `titleBar` items (`command` or `entry`, `hidden`, and `ui.setLabel`,
`ui.setBadge`, `ui.setVisible`, `ui.closePopover` by `id`), plus `align`:
`left` (the default) or `right`. Popovers open upward. The bar is not there at
all unless something is showing in it, so a `hidden` item that
is never shown costs the user no room. An `id` may not be used in both bars.

Items in either bar take an `order` (a number, lower first) to place them
among other extensions' items.

Both are only where an item starts out. The user can hide it, reorder it or
move it to the other bar, and that wins over the manifest and
`ui.setVisible`. Style an item by `[data-extension-item]`, not by the bar it
is in.

### `sidebar`

```json
{ "id": "notes", "title": "Notes", "icon": "notebook-pen", "entry": "views/notes.html",
  "side": "right", "placement": "tab" }
```

A page in the left or right sidebar, added beside what is already there;
nothing of the app's own is replaced. `side` is `left` or `right`;
`placement` says where in it:

| `placement` | What it adds |
| --- | --- |
| `tab` | A tab of its own (the default). On the right, beside Files, Git and Session. On the left, in a column of extension views beside the sidebar, which is there only while one is showing. |
| `top` | A block that folds, above everything else in that sidebar. |
| `bottom` | The same, below everything else. |

One extension may add several, in any mix. A block has its `title` over it. It
takes a `height` in pixels; without one it follows its page
(`qterm.autoResize()`), up to 420px.

`"hidden": true` keeps a view out until the extension shows it:
`qterm.ui.setVisible({ item: "<id>", visible })` shows or hides any of
them, and `qterm.ui.showSidebar({ view: "<id>" })` shows it, opens that
sidebar and, for a tab, turns to it. The page's `context.params` is
`{ projectId, projectPath, sessionId }`, sent again when what is in front
changes. `"when": "git"` shows it only for a project that is a git repository.
Don't give one the `id` of a title-bar or bottom-bar item: `ui.setVisible` would
move both.

`order` (a number, lower first) places a tab or block among the others in
the same place. The app's own tabs on the right sit at fixed places (Files 100,
Git 200, Session 300), so `"order": 250` puts a tab between Git and Session.
Without it a view comes after the app's own.

### `panels`

```json
{ "id": "board", "title": "Board", "icon": "layout-dashboard", "entry": "views/board.html" }
```

A tab in the workspace, opened by a command (`"open": "panel:board"`) or
`qterm.ui.openPanel({ panel: "board", title?, params? })`. `params` arrive
as the page's `context.params`; opened again without them, it keeps the ones it
has.

### `windows`

```json
{ "id": "hud", "title": "HUD", "entry": "views/hud.html", "width": 320, "height": 180,
  "minWidth": 200, "minHeight": 120, "resizable": true, "frame": true,
  "transparent": false, "alwaysOnTop": true }
```

A window of the extension's own: `qterm.ui.openWindow({ window: "hud", params? })`,
`qterm.ui.closeWindow({ window: "hud" })`, or a command with
`"open": "window:hud"`. `"frame": false` with `"transparent": true` makes a
free-floating widget.

### `dialogs`, and asking the user

```json
"dialogs": [{ "id": "new-note", "title": "New note", "entry": "views/new-note.html", "width": 420 }]
```

A page shown over the app until it is answered. Open it from the script or a
page; the call resolves when it closes:

```js
const result = await qterm.ui.openDialog({ dialog: 'new-note', params: { text: '' } });
// in the dialog's page, when done:
qterm.ui.closeDialog({ result: { text } });
```

`result` is whatever the page passed, or `null` if the user dismissed it
(Escape, the backdrop, the close button). `params` arrive as the page's
`context.params`. Without a `height` the dialog follows its page
(`qterm.autoResize()`).

For the common questions there is no page to write: the app draws them, so
they look and behave as its own:

```js
if (await qterm.ui.confirm({ title: 'Clear all notes?', destructive: true, confirmLabel: 'Clear' })) { … }
const name = await qterm.ui.prompt({ title: 'Name this note', placeholder: 'Untitled' });  // string | null
const picked = await qterm.ui.showMenu({
  item: 'status',                       // by this bar item; leave out for the middle of the window
  items: [
    { id: 'open', label: 'Open board', icon: 'layout-dashboard' },
    { id: 'mute', label: 'Mute', checked: true, detail: '⌥M' },
    { separator: true },
    { id: 'clear', label: 'Clear notes', destructive: true },
  ],
});                                     // the id picked, or null
```

A page's own context menu: pass where it was asked for, in the page's
coordinates, and the app draws it there:
`oncontextmenu = (e) => { e.preventDefault(); qterm.ui.showMenu({ x: e.clientX, y: e.clientY, items }) }`.

A bar item that should open a menu rather than a page: give it a `command`,
and have the command call `ui.showMenu({ item: '<its id>', … })`. Confirms
and prompts say which extension is asking. Never build these out of an
`entry` page with `alert`/`confirm`: pages can't call those.

### `settings`

```json
"settings": [
  { "key": "interval", "title": "Refresh every", "type": "select", "default": "5",
    "options": [{ "value": "5", "label": "5 seconds" }, { "value": "30", "label": "30 seconds" }] },
  { "key": "showIdle", "title": "Show idle sessions", "type": "boolean", "default": true },
  { "key": "token", "title": "API token", "description": "From your account page.", "type": "string" }
]
```

Settings of the extension's own, drawn by the app under the extension in
Settings → Extensions. `type` is `boolean`, `string`, `number` or `select`.
Read them with `qterm.settings.all()` or `qterm.settings.get({ key })`
(a setting never changed returns its `default`, or `null`), and follow
changes with the event `settings.changed`, whose payload is all of them.
`qterm.settings.set({ key, value })` changes one from code. Keep
descriptions to one short line. Don't build a settings page of your own for
what these cover.

### `chat`

```json
"chat": {
  "blocks": [{ "language": "kanban", "entry": "views/kanban.html", "height": 120 }],
  "composerActions": [{ "id": "a", "title": "…", "icon": "ruler", "command": "count-text" }],
  "messageActions": [{ "id": "b", "title": "…", "icon": "bookmark-plus", "command": "save-note", "on": "assistant" }],
  "timeline": { "entry": "views/timeline.html", "title": "My timeline" }
}
```

- **`blocks`**: a fenced block with that language in a reply (` ```kanban `)
  is drawn by the page instead of as code. `context.params` is
  `{ source, language, sessionId }`; it arrives again as the reply streams, so
  draw from `qterm.onContext`. Call `qterm.resize()` after drawing (or
  `qterm.autoResize()` once) so the block is as tall as its content.
- **`composerActions`**: buttons by the input. The command gets
  `{ sessionId, text }` (what is typed so far).
  `qterm.ui.insertInComposer({ text, sessionId? })` writes into it.
- **`messageActions`**: hover actions on a message; `on` is `user`,
  `assistant` or `both`. The command gets `{ sessionId, role, itemId, text }`.
- **`timeline`**: a page that takes the place of the conversation's own
  message list (the composer stays). `context.params` is `{ sessionId }`.
  Needs `chat:read`: load with `qterm.chat.get({ sessionId })`, then follow
  `chat.item` (an item added or changed; replace by `item.id`) and
  `chat.removed`. Only one extension's timeline is shown at a time.

To only restyle the chat, use `styles` with the `data-chat*` hooks instead of
a timeline.

### `bots`

```json
"bots": {
  "faces": [{ "id": "cat", "label": "Cat", "image": "faces/cat.svg", "color": "#e58be0",
              "states": { "working": "faces/cat-working.gif", "idle": "faces/cat-asleep.svg", "happy": "faces/cat-happy.svg" } }],
  "poses": { "working": { "speed": 2, "hat": "party" } },
  "moods": { "cool": { "glasses": "shades", "turn": 0.2 } }
}
```

- **`faces`**: a face a bot can wear, picked in the bot's editor. `image` is
  the face at rest; `states` swaps it per pose or mood. Animated images (GIF,
  APNG, animated SVG) are how a face moves.
- **`poses` / `moods`**: change how the built-in faces move: props laid over
  the app's own for that state (`speed`, `jumpEvery`, `jumpHeight`, `jumpSpin`,
  `whirl`, `turn`, `hat`, `glasses`, `headphones`, `bowTie`, `face`,
  `pose: { pitch, roll }`).

State names. Poses: `error` `needs-you` `thinking` `searching` `command`
`using` `working` `idle` (asleep; `sleeping` works too). Moods: `happy` `excited` `celebrating` `proud`
`grateful` `playful` `surprised` `curious` `confused` `focused` `creative`
`cool` `relaxed` `worried` `sorry` `sad` `sleepy`.

### `orbs`

```json
"orbs": {
  "label": "Pixel",
  "tint": true,
  "states": { "connecting": "orbs/thinking.svg", "waiting": "orbs/waiting.svg", "idle": "orbs/idle.svg" }
}
```

A way of drawing what agents are doing, wherever it shows: an image (SVG, GIF,
WebP, PNG) per state. It is a choice beside the app's Orbs and Loaders in
Settings → Appearance → Activity, and used once the user picks it there. Say so
when you hand one over: installing it changes nothing by itself.

- `states`: `connecting` (thinking, the usual one while an agent works),
  `searching`, `using` (running a command), `working` (agents or commands in the
  background), `compacting`, `waiting` (needs the user), `done`, `idle`. States
  left out are drawn as orbs.
- `tint`: draw the images' shape in the project's colour, which is how the app
  says whose a session is. Their own colours are dropped, so draw them in one
  colour on a clear background. Without it they are shown as they are.
- `label`: what it is called there; the extension's name without one.

They are drawn at 12 to 20px. Animate inside the file (SMIL or CSS in an SVG): the
app turns nothing for you. Keep `idle` and `done` still.

### `tools`

```json
{ "name": "save_note", "description": "Save a short note the user can read in the Notes tab.",
  "inputSchema": { "type": "object", "properties": { "text": { "type": "string" } }, "required": ["text"] } }
```

A tool agents in the app can call, shown to them as `ext_<id>__<name>` (dashes in
the id become underscores) once the script answers it. Needs `agent:tools` and a
`main` script: `qterm.tools.register(name, async (args, context) => result)`.
`context` is `{ sessionId, projectId, cwd }` of the calling session. Write the
description for an agent that has never heard of the extension.

### `editor`

```json
"editor": { "lineNotes": true }
```

A note after the line the cursor is on in the file viewer, with markdown on
hover (who last changed it, a lint, a coverage count). Needs `files:read` and
a `main` script, which answers it:

```js
qterm.editor.provideLineNote(async ({ projectId, path, line, version }) =>
  ({ text: 'Asha, 3 months ago · fix the retry loop', hover: '**fix the retry loop**…' }));
```

`line` counts from 1; `version` changes whenever the file on disk does, so
cache by it. Return `null` for no note. It is asked on every move to another
line, so answer fast. Notes are held back while the file has unsaved edits.
`text` is one line (200 chars); `hover` is untrusted markdown: links open in
the browser, nothing else runs. `qterm.editor.refresh()` has the viewer ask
again, for a note that changed (a setting, a slow lookup that came in). One note
shows at a time, from the first extension that has one, and none while the
user has the app's own blame on.

## The background script

```js
export default async function activate(qterm) {
  qterm.commands.register('count-sessions', async (args) => 'a toast');
  qterm.tools.register('save_note', async (args, context) => ({ saved: true }));
  qterm.events.on('session.status', ({ sessionId, state }) => {});
  qterm.views.onRequest('notes.list', async (payload) => []);   // answers a page
  qterm.views.post('notes.changed', notes);                     // event to every open page
  qterm.log('up');                                              // or console.log
}
export function deactivate() {}                                   // optional, before it stops
```

`qterm.extension` is `{ id, version, dir }`. Everything in the host API below
is on `qterm` as `qterm.<namespace>.<method>(params)` and returns a
promise; a call the extension has no grant for rejects with a message naming the
capability. The script is restarted on reload, so keep state in
`qterm.storage`, not in variables. Node built-ins are available
(`node:fs`, `node:child_process`, `fetch`).

## Pages

```html
<!doctype html>
<meta charset="utf-8" />
<script src="/__sdk.js"></script>
<div id="out"></div>
<script>
  qterm.ready.then(async (context) => {
    document.getElementById('out').textContent = JSON.stringify(await qterm.sessions.list());
  });
</script>
```

- `/__sdk.js` must be loaded first; it provides `window.qterm`.
- `qterm.ready` resolves with the context once the app has answered. Call
  the host API after it.
- `qterm.context` is `{ extensionId, viewId, kind, params }`; `kind` is
  `titlebar` (either bar), `sidebar`, `panel`, `window`, `dialog`, `chat-block` or `chat-timeline`.
  A bar's page gets `{ projectId, projectPath, sessionId, cwd }` as its params.
  `qterm.onContext(handler)` runs when it changes.
- `qterm.events.on(name, handler)`: app events and the script's
  `views.post`. Returns a function that stops listening.
- `qterm.worker.request(name, payload)`: asks the background script
  (`views.onRequest`).
- `qterm.resize(height?)` / `qterm.autoResize()`: for chat blocks and
  popovers.
- `qterm.theme` is `{ id, base, scheme, dark, tokens }`. The SDK sets every token
  on `:root`, so style pages with `var(--foreground)`, `var(--muted-foreground)`,
  `var(--border)`, `var(--primary)`, `var(--card)`, `var(--accent)` and they
  follow the app's theme, including when it changes.
- Pages are sandboxed: keep data in `qterm.storage`, not in cookies or
  `localStorage`, which go when the app restarts. No `alert/confirm/prompt`,
  no popups, no navigation away, no access to the app's DOM. Inline scripts and styles are allowed. Link the extension's own
  files with relative paths.

## Host API

All take one object and return a promise.

| Method | Params | Returns / does |
| --- | --- | --- |
| `app.info` | | `{ name, version, platform }` |
| `extension.info` | | `{ id, name, version, capabilities }` (what was granted) |
| `settings.all` / `settings.get` / `settings.set` | none / `{ key }` / `{ key, value }` | the extension's declared settings |
| `storage.get` | `{ key }` | the value or `null` |
| `storage.all` | | everything stored |
| `storage.set` | `{ key, value }` | JSON values; 5 MB per extension |
| `storage.delete` | `{ key }` | |
| `worker.request` | `{ name, payload? }` | asks the background script; `qterm.worker.request(name, payload)` in a page |
| `ui.toast` | `{ message, description?, tone? }` | `tone`: `success`, `error` |
| `ui.openPanel` | `{ panel, title?, params? }` | opens or focuses the tab |
| `ui.showSidebar` | `{ view }` | opens the sidebar a view is in and turns to it |
| `ui.setSidebar` | `{ side, open? }` | opens or closes the `left` or `right` sidebar; without `open`, toggles |
| `ui.setBadge` | `{ item, text }` | count on a bar item's corner (8 chars) |
| `ui.setLabel` | `{ item, text?, tone?, segments? }` | text beside a bar item's icon (32 chars), or up to 4 dotted segments |
| `ui.setVisible` | `{ item, visible }` | shows or hides a bar item or a sidebar view |
| `ui.closePopover` | `{ item }` | closes the page under a bar item |
| `ui.setTheme` | `{ theme }` | applies one of the extension's themes |
| `ui.insertInComposer` | `{ text, sessionId? }` | into that conversation, or the one in front |
| `ui.openWindow` / `ui.closeWindow` | `{ window, params? }` | |
| `ui.openDialog` | `{ dialog, title?, params? }` | resolves the page's result, or `null` if dismissed |
| `ui.closeDialog` | `{ result? }` | closes the extension's open dialog |
| `ui.confirm` | `{ title, description?, confirmLabel?, destructive? }` | `true` / `false` |
| `ui.prompt` | `{ title, description?, placeholder?, value?, confirmLabel? }` | the text, or `null` |
| `ui.showMenu` | `{ items, item?, title?, x?, y? }` | the id picked, or `null` |
| `ui.revealSession` | `{ sessionId }` | brings a session to the front |
| `ui.revealTerminal` | `{ terminalId }` | brings a terminal to the front |
| `ui.openFile` | `{ projectId, path, line? }` | opens a project file in the app's viewer |
| `ui.openSettings` | `{ section? }` | opens Settings (the extensions page by default) |
| `workspace.active` | | `{ projectId, sessionId, cwd }` in front |
| `projects.list` | | `[{ id, name, path, color }]` (also `workspace.projects`) |
| `sessions.list` | `{ projectId?, archived? }` | `[{ id, name, projectId, cwd, agent, view, state, doing, worktree?, isBot, extensionId, background, archived, readOnly, createdAt }]`; `archived: true` lists archived ones instead |
| `sessions.get` | `{ sessionId }` | one of the above; rejects if it is gone |
| `activity.get` | | `{ input, done, running }`: sessions blocked on the user, finished unread, and mid-turn, the latest to change first, each `[{ sessionId, name, project?, color? }]` |
| `agents.list` | | `[{ id, name, isDefault, chat, defaultView, models: [{ id, label, description, efforts }], permissionModes }]`: the agents the user has on. `models` may be empty until that agent has run in a chat once |
| `sessions.create` | `{ projectId, name?, agent?, view?, model?, effort?, permissionMode?, prompt?, reveal?, background? }` | the new session. `agent` is an id from `agents.list` (default: the user's). `view` is `chat` or `cli` (default: the user's setting). `model`, `effort` and `permissionMode` (`ask`, `accept-edits`, `plan`, `auto`, `full-access`) apply to this session only and need a chat, so giving any opens it in chat. `background: true` lists it under the extension instead of with the user's sessions, never brings it to the front, and archives it once its turn is done |
| `sessions.prompt` | `{ sessionId, prompt }` | sends a prompt as the user |
| `sessions.interrupt` | `{ sessionId }` | |
| `sessions.archive` | `{ sessionId }` | archives one this extension started |
| `sessions.remove` | `{ sessionId }` | removes one this extension started, archived or not |
| `sessions.reset` | `{ sessionId }` | a fresh conversation in one this extension started; the next prompt starts it. Rejects while the agent is working |
| `connectors.status` | `{ projectId?, agent?, refresh? }` | `{ supported, checkedAt, error?, connectors: [{ name, agentName, kind, plugin, status, detail }] }`: the MCP servers and connectors the agent (default: the user's) loads in a project (default: Home). The app's last check unless `refresh: true`, which checks every server (10 to 20 seconds) |
| `chat.get` | `{ sessionId }` | `{ sessionId, view, status, model, items, working, … }`; no items for a `cli` session |
| `pullRequests.list` | `{ projectId, state?, query?, include? }` | `{ available, prs, more, reason? }`; `state` is `open` (default) or `closed`, `include` is PR numbers to list however old while they are open |
| `pullRequests.forBranch` | `{ projectId }` | `{ available, pr }`: the checked-out branch's pull request |
| `pullRequests.forCommit` | `{ projectId, hash }` | the pull request a commit came in with (`{ number, title, url, state, … }`), or `null` |
| `pullRequests.linked` | `{ projectId }` | `[{ url, number, sessionId, session, title, state, checks }]`: the ones its sessions are on |
| `pullRequests.open` | `{ projectId, number }` | opens it in the app |
| `git.status` | `{ projectId }` | `{ isRepo, branch, upstream, ahead, behind, files: [{ path, code, staged, unstaged }], … }` |
| `git.branches` | `{ projectId }` | `{ current, local, remote }` |
| `git.blame` | `{ projectId, path }` | `{ lines, commits }`: `lines[i]` is the hash that last changed line `i + 1` (`null` if not committed yet); `commits[hash]` is `{ hash, author, ts, summary }`. `null` for an untracked file |
| `git.commit` | `{ projectId, hash }` | `{ hash, author, email, ts, subject, body, files, url? }` (`url`: its page on the origin's host); rejects when there is no such commit |
| `editor.refresh` | | the file viewer asks `provideLineNote` again |
| `files.list` | `{ projectId, path? }` | the entries of a folder (`path` relative to the project): `[{ name, path, kind }]` |
| `files.read` | `{ projectId, path }` | `{ kind: 'text', content, size, mtimeMs }`, or `kind: 'binary'`, `'too-large'` or `'error'` |
| `files.write` | `{ projectId, path, content }` | `{ ok }` |
| `terminals.list` | `{ projectId? }` | `[{ id, name, projectId, cwd, command, running, exitCode }]`: shells, not agents' sessions |
| `terminals.focused` | | `{ sessionId }`: the terminal or session in front, `""` when none is |
| `terminals.read` | `{ terminalId, maxChars? }` | the same, plus `output` (plain text tail) and `truncated` |
| `terminals.create` | `{ projectId, name?, cwd?, command? }` | the new terminal; `command` is run in it and it stays open |
| `terminals.write` | `{ terminalId, input, submit? }` | types into one; Enter follows unless `submit: false` |
| `terminals.interrupt` | `{ terminalId }` | Ctrl-C |
| `usage.report` | | per agent: `{ agent, name, totals, byModel, daily, limits, … }` |
| `keepAwake.get` / `keepAwake.set` | none / `{ mode }` | `{ mode, active, lid }`; `mode` is `always`, `agents` (while one works) or `off` |
| `system.keepAwake` | `{ active? }` | the same with a plain switch; without `active`, reads |
| `bots.list` | | `[{ id, name, purpose, color, face, sessionId, mood, jobs: [{ id, title, status, projectId }] }]` |
| `bots.express` | `{ botId, mood, seconds? }` | a mood name, or `null` to clear |
| `notifications.show` | `{ title?, body? }` | a system notification, with the extension's name on it |
| `clipboard.readText` / `clipboard.writeText` | none / `{ text }` | reading gives `{ text }` |
| `shell.openExternal` | `{ url }` | opens an http or https link in the default browser |
| `system.usage` | `{ breakdown? }` | `{ cpuPercent, cores, memoryUsedBytes, memoryTotalBytes, memoryPressure, app, groups }`; `breakdown: true` fills `groups` (per session or terminal, with `name` and `projectId`) and `app` (all of them together), and costs a process listing, so ask for it only while it is shown |

`state` is `running`, `waiting` (the agent needs the user), `done` (finished,
not looked at yet) or `idle`. `doing` is what one that is `running` is at:
`thinking`, `searching`, `editing`, `command`, `tool`, `connecting`,
`compacting` or `background` (its turn is over, what it started isn't); `""`
otherwise. `worktree` names the git worktree it works in, when that isn't the
project's own folder. Apps before 2.9 send neither. Sessions run by a bot or an orchestrator's lead
(`readOnly`) refuse `sessions.prompt` and `sessions.interrupt`, as they do for
the user. `sessions.archive`, `sessions.remove` and `sessions.reset` refuse any
session the extension didn't start itself.

Extensions written against earlier names keep working: `sessionId` and `text`
for a terminal, `message`, `ok` and `cancel` in `ui.confirm`, `durationMs` in
`bots.express`, `page` in `ui.openSettings`. Use the ones above in new ones.

## Events

| Event | Payload | Needs |
| --- | --- | --- |
| `session.status` | `{ sessionId, state }` | `workspace:read` |
| `session.doing` | `{ sessionId, doing }`: what a running session is at now, `""` once it isn't | `workspace:read` |
| `session.created` | a session, as in `sessions.list` | `workspace:read` |
| `session.renamed` | `{ sessionId, name }` | `workspace:read` |
| `session.removed` | `{ sessionId }` | `workspace:read` |
| `project.added` / `project.removed` | `{ id, name, path }` / `{ id }` | `workspace:read` |
| `agent.event` | `{ sessionId, event, tool, ts }`: raw agent activity | `workspace:read` |
| `chat.status` | `{ sessionId, status }`: `working`, `idle` or `error` | `workspace:read` |
| `activity.changed` | as `activity.get` returns | `workspace:read` |
| `chat.item` | `{ sessionId, item }` | `chat:read` |
| `chat.removed` | `{ sessionId, itemId }`; `itemId` is `null` when the whole conversation went | `chat:read` |
| `bot.job` | `{ id, botId, title, status }` | `bots:read` |
| `terminal.created` / `terminal.removed` | `{ id, name, projectId }` / `{ id }` | `terminals:read` |
| `keepAwake.changed` | `{ mode, active, lid }` | `system:read` |
| `settings.changed` | all of the extension's settings | |
| `theme.changed` | `{ id, base, scheme }` (pages get the full theme) | |
| `workspace.active` | `{ projectId, sessionId }`; pages only | `workspace:read` |
| `window.visibility` | `{ visible }`; script only. Stop timers while the app's window is hidden | |

Plus any name the script sends with `qterm.views.post`.

## When something doesn't work

- Nothing shows, by `app_extension_list`: is it enabled, is there an `error`, is a
  capability or the background script waiting for approval?
- `allExtensionsOff` in `app_extension_list`: the user has every extension held
  off. They turn them on in Settings → Extensions.
- A stylesheet hid the app: the app menu's Turn Off All Extensions brings it back.
- A command does nothing: it has neither `open` nor a `commands.register` in
  the script, or the script failed to start. `app_extension_logs`.
- A page is blank: it didn't load `/__sdk.js`, called the API before
  `qterm.ready`, or tried to load something remote without `network`.
- "needs the … capability": add it to `capabilities`, reload, and ask the user
  to approve it in Settings → Extensions.
- A chat block stays one line tall: call `qterm.resize()` after drawing.
- Changes not showing: `app_extension_reload`. Only linked extensions follow edits;
  one installed from a zip or copied from a folder has to be installed again.
