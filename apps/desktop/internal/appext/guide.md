# Building a Qterm app extension

An app extension changes Qterm itself: a theme, a stylesheet, a title-bar or
bottom-bar item, a sidebar tab or block, a workspace panel, a window, a dialog,
chat blocks and actions, bot faces, activity-orb art, line notes in the file
viewer, or tools for agents. It is a folder with `qterm-extension.json` and the
files it names. Not for browser, editor or agent CLI plugins.

## Workflow

1. Make a folder anywhere (for example `~/qterm-extensions/<id>/`).
2. Write `qterm-extension.json`, the pages and an optional `main.mjs`.
3. `app_extension_validate { path }`: parses the manifest and checks every file
   it names exists. Fix everything it reports.
4. `app_extension_install { path, link: true }`: the user is asked to approve.
   `link` runs it from the folder, so edits only need a reload.
5. `app_extension_reload { id }` after each change; `app_extension_logs { id }`
   shows what the background script printed and why it failed.

`app_extension_list` shows what is installed and what the catalog offers
(`app_extension_install { catalog: "<folder>" }` installs one). The user is
asked before every install; a declined install returns `installed: false`.

## Manifest

```json
{
  "manifestVersion": 1,
  "id": "my-extension",
  "name": "My extension",
  "version": "1.0.0",
  "description": "One short line.",
  "author": "You",
  "homepage": "https://example.com",
  "main": "main.mjs",
  "capabilities": ["workspace:read"],
  "screenshots": ["shot.png"],
  "contributes": {}
}
```

- `id`: lowercase letters, digits and dashes. `version`: bump it on each change.
- `main`: a background Node script (ES module). Needs the user's approval to run.
- `screenshots`: up to 8 images shown on the Extensions page.
- Paths are relative to the folder and can't leave it.

## Capabilities

Ask only for what you use; the user sees each one before installing.
A capability this app doesn't know is left out with a warning.

| Capability | Allows |
| --- | --- |
| `workspace:read` | projects, sessions, agents, activity, the active project and session |
| `sessions:control` | start sessions, send prompts, interrupt; archive, remove or reset its own |
| `connectors:read` | the MCP servers an agent loads and whether each is reachable |
| `chat:read` | a session's conversation |
| `bots:read` / `bots:control` | bots and their jobs / a bot's mood |
| `git:read` | status, branches, blame, one commit |
| `pullRequests:read` | pull requests of a project |
| `files:read` / `files:write` | files inside a project |
| `terminals:read` / `terminals:control` | terminals and their output / open, type, interrupt |
| `usage:read` | the agents' plan usage |
| `system:read` / `system:control` | CPU and memory / keep the Mac awake |
| `notifications`, `clipboard`, `shell:open` | system notifications, clipboard, open links |
| `network` | its pages load `https:` and `wss:`; without it they reach only their own files |
| `agent:tools` | add tools agents can call |

## Contributions

All lists hold at most 64 entries; every `id` is unique in its list.

- `themes`: `{ id, label, base?, colors?, terminal?, fonts?, radius?, style?, editor? }`.
  Only `id` and `label` are required: a theme can change two colours, or only the fonts.
  - `base`: `"dark"`, `"modern-dark"`, `"light"` or `"high-contrast"`.
  - `colors`: `{ "<token>": "<css>" }`, the app's CSS variables without `--`
    (`background`, `foreground`, `primary`, `muted`, `border`, `sidebar`, `panel`, `rail`, ...)
    and the chat's own: `chat` (the conversation's background), `chat-user` and
    `chat-user-foreground` (the user's messages), `chat-assistant` (replies; setting
    it draws them as cards) and `composer` (the input).
  - `terminal`: xterm colours, `{ "background"?, "foreground"?, "cursor"?, "selectionBackground"?,
    "black"?, "red"?, ... "brightWhite"? }`.
  - `fonts`: `{ sans?, mono?, terminal?, faces? }`. `sans` is the interface, `mono`
    code, `terminal` the terminal. Each is a CSS font stack of names, like
    `"'Dusk Sans', system-ui, sans-serif"`. `faces: [{ family, file, weight?, style? }]`
    loads `.woff2`, `.woff`, `.ttf` or `.otf` files from the extension.
  - `radius`: the base corner radius, like `"0.4rem"` or `"6px"` (default `"0.6rem"`).
  - `style`: a `.css` file on only while the theme is; its relative `url()`s load from the folder.
  - `editor`: a VS Code colour theme `.json` (`colors` and `tokenColors`) for the code
    editor and code in chat and diffs. Only its editor colours are read; strict JSON, no comments.
  - Files stay inside the extension's folder.
- `fonts`: `{ sans?, mono?, terminal?, faces? }` as above, on under any theme. A theme's own fonts win.
- `styles`: `{ file, windows?: ["app","panel","overlay","quick-entry"] }`, a CSS file applied to the app.
- `titleBar`: `{ id, title, icon?, command? | entry?, width?, height?, hidden?, order? }`.
  `entry` opens a popover page; `command` runs a command.
- `bottomBar`: the same, plus `align: "left"|"right"`. The bar is there only while something is showing in it.
  Both bars are only where an item starts out: the user can hide it, reorder it or move it to the other bar,
  and that wins over the manifest and `ui.setVisible`. Style an item by `[data-extension-item]`, not by its bar.
- `sidebar`: `{ id, title, entry, side: "left"|"right", icon?, placement: "tab"|"top"|"bottom", when?: "git", height?, hidden?, order? }`.
- `panels`: `{ id, title, entry, icon? }`, a page opened as a workspace tab.
- `windows`: `{ id, title, entry, width?, height?, minWidth?, minHeight?, resizable?, frame?, transparent?, alwaysOnTop? }`.
- `dialogs`: `{ id, title, entry, width?, height? }`.
- `commands`: `{ id, title, icon?, keybinding?, open? }`. Listed in the command palette.
  `keybinding` like `"Mod+Alt+9"` (`Mod` is Cmd); a key the app already uses stays off.
  `open` (`panel:<id>`, `dialog:<id>`, `sidebar:<id>`, `theme:<id>`) needs no script;
  otherwise `main` registers it. A string the handler returns is shown as a toast.
- `settings`: `{ key, title, type: "boolean"|"string"|"number"|"select", description?, default?, options?: [{ value, label }] }`.
  Shown on the extension's page; read with `settings.all`.
- `chat`: `blocks: [{ language, entry, height? }]` renders fenced code blocks of
  that language; `composerActions` / `messageActions: [{ id, title, command, icon?, on?: "user"|"assistant"|"both" }]`;
  `timeline: { entry, title? }` replaces the chat timeline.
- `bots`: `faces: [{ id, label, image, color?, states?: { "<state>": "<image>" } }]`, plus `poses` and `moods`.
- `orbs`: `states: { "<state>": "<image>" }` art for the activity orb.
- `editor`: `{ "lineNotes": true }` (needs `files:read` and `main`), see below.
- `tools`: `[{ name, description, inputSchema? }]` (needs `agent:tools` and `main`).
  Agents see `ext_<id with _>__<name>`.

## Pages

Every `entry` is an HTML page in a sandboxed frame, themed with the app's CSS
variables. Load the SDK first:

```html
<script src="/__sdk.js"></script>
<script type="module">
  await qterm.ready;                       // qterm.context has the item and project
  const projects = await qterm.projects.list();
  qterm.events.on('session.status', (e) => render(e));
  qterm.autoResize();                      // popovers and blocks fit their content
</script>
```

- `qterm.<namespace>.<method>(params)` calls the host API below.
- `qterm.worker.request(name, payload)` asks the background script.
- `qterm.events.on(name, handler)` returns an unsubscribe function.
- Colors: `var(--background)`, `var(--foreground)`, `var(--muted-foreground)`, `var(--primary)`, `var(--border)`.

## Background script

```js
export default async function activate(qterm) {
  qterm.commands.register('hello', async () => 'Hello');
  qterm.tools.register('count_files', async (args, context) => ({ count: 3 }));
  qterm.views.onRequest('stats', async (payload) => ({ ok: true }));
  qterm.events.on('session.status', (e) => qterm.views.post('status', e));
  qterm.editor.provideLineNote(async ({ projectId, path, line, version }) =>
    line === 1 ? { text: 'First line', hover: '**markdown**' } : null);
}
export function deactivate() {}
```

- Runs in Node with full access to this Mac; `console.log` goes to the logs.
- `qterm.views.post(name, payload)` reaches the extension's open pages as an event.
- Line notes: asked on every move to another line, so answer fast. `version`
  changes when the file on disk does; cache by it. Call `qterm.editor.refresh()`
  when a note changes.

## Host API

Pages and scripts call the same methods. Params are one object.

| Method | Needs | Params → result |
| --- | --- | --- |
| `extension.info`, `app.info` | | its manifest and state; the app's name and version |
| `storage.get/set/delete/all` | | `{ key, value? }`, the extension's own storage |
| `settings.all/get/set` | | its settings; `settings.changed` fires on change |
| `ui.toast` | | `{ message, description?, tone? }` |
| `ui.setLabel`, `ui.setBadge`, `ui.setVisible` | | `{ item, text? | badge? | visible }` for its bar items |
| `ui.openPanel`, `ui.openDialog`, `ui.closeDialog`, `ui.openWindow`, `ui.closeWindow`, `ui.closePopover` | | `{ panel }`, `{ dialog }`, `{ window }` |
| `ui.confirm`, `ui.prompt`, `ui.showMenu` | | ask the user; resolve with the answer |
| `ui.openFile`, `ui.revealSession`, `ui.revealTerminal`, `ui.openSettings`, `ui.insertInComposer`, `ui.setTheme`, `ui.showSidebar`, `ui.setSidebar` | | |
| `projects.list`, `workspace.active` | workspace:read | |
| `sessions.list` | workspace:read | `{ projectId?, archived? }` |
| `sessions.get` | workspace:read | `{ sessionId }` → `{ id, name, projectId, agent, view, state, extensionId, background, archived, readOnly }` |
| `agents.list` | workspace:read | agents with `models`, `efforts`, `permissionModes`, `defaultView` |
| `activity.get` | workspace:read | sessions waiting, done and working |
| `sessions.create` | sessions:control | `{ projectId, prompt?, name?, agent?, view?: "chat"|"cli", model?, effort?, permissionMode?, reveal?, background? }` |
| `sessions.prompt`, `sessions.interrupt` | sessions:control | `{ sessionId, prompt? }`; not on read-only sessions |
| `sessions.archive`, `sessions.remove`, `sessions.reset` | sessions:control | `{ sessionId }`, only sessions it started |
| `connectors.status` | connectors:read | `{ projectId?, agent?, refresh? }` |
| `chat.get` | chat:read | `{ sessionId }` |
| `bots.list` / `bots.express` | bots:read / bots:control | `{ botId, mood, durationMs? }` |
| `git.status`, `git.branches` | git:read | `{ projectId }` |
| `git.blame` | git:read | `{ projectId, path }` → `{ commits, lines }` or null |
| `git.commit` | git:read | `{ projectId, hash }` → subject, body, author, email, ts, files, url |
| `pullRequests.list`, `pullRequests.forBranch`, `pullRequests.linked`, `pullRequests.open` | pullRequests:read | `{ projectId, ... }` |
| `pullRequests.forCommit` | pullRequests:read | `{ projectId, hash }` → the PR or null |
| `files.list`, `files.read` / `files.write` | files:read / files:write | `{ projectId, path, content? }` |
| `editor.refresh` | | viewers ask for line notes again |
| `terminals.list`, `terminals.read`, `terminals.focused` | terminals:read | |
| `terminals.create`, `terminals.write`, `terminals.interrupt` | terminals:control | |
| `usage.report` | usage:read | |
| `system.usage`, `keepAwake.get` | system:read | |
| `keepAwake.set` | system:control | `{ active }` |
| `notifications.show` | notifications | `{ title, body? }` |
| `clipboard.readText` / `clipboard.writeText` | clipboard | |
| `shell.openExternal` | shell:open | `{ url }` |

`background: true` on `sessions.create` lists the session under the extension in
the sidebar and archives it once its turn is done. Model, effort and mode apply
to that session only and need the chat view.

## Events

Delivered to pages and the script of extensions granted the capability.

| Event | Needs | Payload |
| --- | --- | --- |
| `session.created` / `session.renamed` / `session.removed` | workspace:read | the session / `{ sessionId, name }` / `{ sessionId }` |
| `session.status` | workspace:read | `{ sessionId, state: waiting|running|done|idle }` |
| `project.added` / `project.removed` | workspace:read | `{ id, name, path }` / `{ id }` |
| `activity.changed` | workspace:read | what `activity.get` returns |
| `workspace.active` | workspace:read | `{ projectId, sessionId }` (pages only) |
| `chat.item` / `chat.removed` | chat:read | `{ sessionId, item }` / `{ sessionId, itemId }` |
| `chat.status` | workspace:read | `{ sessionId, status: working|idle|error }` |
| `agent.event` | workspace:read | `{ sessionId, event, tool?, ts }` |
| `terminal.created` / `terminal.removed` | terminals:read | `{ id, name, projectId }` / `{ id }` |
| `bot.job` | bots:read | `{ id, botId, title, status }` |
| `keepAwake.changed` | system:read | `{ active }` |
| `theme.changed`, `window.visibility`, `settings.changed` | | |

## Starter

`qterm-extension.json`:

```json
{
  "manifestVersion": 1,
  "id": "hello-panel",
  "name": "Hello panel",
  "version": "1.0.0",
  "description": "A workspace tab listing projects.",
  "main": "main.mjs",
  "capabilities": ["workspace:read", "notifications"],
  "contributes": {
    "panels": [{ "id": "hello", "title": "Hello", "entry": "panel.html", "icon": "sparkles" }],
    "commands": [
      { "id": "open", "title": "Hello: Open", "open": "panel:hello", "keybinding": "Mod+Alt+H" },
      { "id": "ping", "title": "Hello: Ping" }
    ]
  }
}
```

`panel.html`:

```html
<!doctype html>
<meta charset="utf-8" />
<script src="/__sdk.js"></script>
<ul id="list" style="padding: 12px 20px"></ul>
<script type="module">
  await qterm.ready;
  const projects = await qterm.projects.list();
  document.getElementById('list').innerHTML = projects.map((p) => `<li>${p.name}</li>`).join('');
</script>
```

`main.mjs`:

```js
export default async function activate(qterm) {
  qterm.commands.register('ping', async () => {
    await qterm.notifications.show({ title: 'Hello', body: 'From the extension.' });
    return 'Sent';
  });
}
```
