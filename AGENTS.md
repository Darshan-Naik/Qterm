# Qterm — Agent Guide

## Core goal: speed

Qterm must feel **lightning fast**. That is why the stack is **Go + TypeScript** (Wails) — not Electron-heavy abstractions. Treat latency, jank, and unnecessary work as bugs.

This repo is a pnpm + Go monorepo:

```
packages/ui/    # Qterm's page: all of its UI, for every app that shows it
apps/desktop/   # The Mac app: the Go engine, its windows (Wails), and the entries of its pages
apps/remote/    # The page on the web, for an engine that is somewhere else. Not hosted yet
apps/web/       # Marketing site (Next.js, Vercel)
apps/extensions/ # The extension catalog, read live from main by the app
apps/doodles/   # The doodles over the chat box, read live from main (see its README)
```

### Performance rules

- **PTY path stays off React** — terminal output writes straight to xterm; never put PTY chunks in React state or the UI store.
- **Batch before emit** — coalesce high-frequency PTY reads / IPC / EventsEmit (see `internal/ptyemit`); don’t fire one JSON+base64 round-trip per OS read.
- **Scrollback must stay O(chunk)** — no full-buffer copies on every append; prefer amortized/in-place trim and per-session locking (`internal/scrollback`).
- **Config writes are async** — never block hot paths on synchronous full `config.json` rewrites; debounce + atomic tmp+rename (`internal/config`).
- **Store selectors stay cheap** — select primitives or stable refs; never `.filter()` / `.map()` inside `useUI(...)` (defeats memoization). Prefer per-id slices (`paneAnimations[id]`) over whole dictionaries.
- **Drag / resize = rAF** — pointer-move updates at most once per frame; debounce PTY `ResizeSession` IPC; persist layout/prefs on drag end, not every pixel.
- **Don’t re-render the world** — one session’s agent animation must not re-render every sidebar row and pane.
- **Hotkeys are hot** — match shortcuts once per keydown; cache resolved bindings; avoid alloc/scan storms on every typed character.
- **Measure before micro-opt** — skip theoretical nits on tiny trees; fix real jank (firehose output, drag storms, selector fan-out) first.
- When adding features, ask: *does this add work on the typing / PTY / resize path?* If yes, redesign.

## Code structure

```
packages/ui/src/
  app/           # thin shell: App, providers, bootstrap, hotkeys, layout
  features/      # sidebar, panes, settings, terminal, palette, hooks
  store/         # types, store, prefs, theme, splits (+ ui barrel)
  lib/           # shared domain logic (sessions, panes, utils)
                 # Files, diffs, reviews and pull requests are tabs of the pane tree:
                 # panelTabs.ts (the tab's id says all it shows), openWorkspaceTab.ts.
                 # With one in front, the session being worked with is workingSession.ts.
  components/ui/ # shadcn primitives. How it looks and moves is in packages/ui/DESIGN.md: read it before any UI work
  hooks/         # shared React hooks

apps/desktop/internal/agentcli/
  core/          # Adapter interface, schema, shared install/hook helpers
  cli/<name>/    # one folder per CLI with an integration of its own (claude, codex, gemini, grok, cursor, agy)
  cli/catalog/   # the rest: one table entry each (table.go), read by one adapter
  api.go         # app/bridge facade — ListCLIs, Install, ListSessions, Resume
  bridge/        # HTTP hook server + stdio MCP

  # Nothing for every session on the computer: Qterm's plugin (tools, hooks, skill) is for those
  # started in Qterm. An adapter that can is a core.SessionPlugin, and the launch command brings it:
  # Claude's and Grok's from the app's folder (--plugin-dir); Codex's is installed but switched off,
  # and a session switches it on. Antigravity, Cursor and Gemini have no way to do that, so in a
  # terminal they have only hooks that do nothing outside Qterm. Never register the MCP server in an
  # agent's own files: every session would start it. A chat of any agent is handed it (acpMCPServers).

apps/desktop/app_checkouts.go, packages/ui/src/lib/checkout.ts
  # A project's files are in its own folder or one of its worktrees: a checkout.
  # What works on files takes a checkout id, never a bare path, and follows
  # checkoutInFront (the focused session's or file's, else the one picked in the sidebar).

packages/ui/src/features/prompt/
  # Every box that takes a prompt is PromptInput (PromptField in a form) with usePromptMenu:
  # never a textarea. Outside it a prompt is one plain string, tags and all (references.ts,
  # features/review/noteText.ts). Show one with PromptText, name one with readablePrompt
  # (Go: internal/prompttext). A new thing to tag is an item in promptMenuItems.ts, a kind in
  # tokens.ts and a chip in TokenChip.tsx. Agent, model and effort are picked with AgentModelPicker.
  # What a model or agent can do comes from it, never from a fixed list: effort levels, speeds and
  # ultracode are on chat.ModelInfo, and the modes are the agent's (core.ChatModes) less what the
  # model rules out (internal/chat/modes.go, lib/permissionModes.ts). A mode that can't be had falls
  # to the next one down, never up. The same mode name means different things to different agents
  # ("auto" is a review for one, no questions at all for another): map each in its catalog entry from
  # its own docs, never by its name. An effort carries to the nearest level (NearestEffort).
  # Picking another agent for a chat only sets it up (app_chat_next.go): the chat stays with the one
  # it has until a message goes out, and picking that one again undoes it.

apps/desktop/internal/activity/
  # What every session's agent is doing (working, blocked, done, background
  # work). Ask it or subscribe; never work it out from the pty, chat or window.

apps/desktop/internal/agentpick/
  # Which agent work goes to when the user isn't picking: a named agent, model and
  # effort checked, what is wrong with an agent now (learnt from failed turns), and
  # that work handed on never runs with more permission than whoever handed it on.
  # What there is to pick from is app_agent_choice.go.

apps/desktop/app_delegation.go, internal/delegation/
  # Work one session hands another: an ordinary sub-session with the task on it.
  # Its result goes back as a message, so nobody polls.
  # Why a turn failed, and who hears of it: internal/chat/failure.go, onTurnFailure.
  # Waiting out a usage limit is kept on the session: app_limit_resume.go.

apps/desktop/app_control_manage.go, app_settings.go
  # Agents managing the app for the user. What a user can do here an agent should be able to
  # do when asked: add the tool with the feature. A new setting gets a line in app_settings.go,
  # by its name in Settings; one that decides what agents may do, what is spent or what gets
  # installed asks the user each time, and so does what can't be undone (confirmed). Workers and
  # team members aren't offered these. A setting changed there reaches the windows as
  # settings:changed (app/followSettings.ts, useSettingsChanged).

apps/desktop/app_question.go, packages/ui/src/lib/appQuestions.ts
  # What Go has to ask the user, asked in the main window with its own dialog. The system's
  # dialog is only the fallback, for when no page answers.

apps/desktop/app_orchestrator_*.go, internal/orchestrators/
  # A lead and the team it hires. _agents.go is what each member runs on (the
  # user's choice per role, else the lead's), _recovery.go what happens when that
  # one can't go on (the team deals with it, not the user), _move.go a change of
  # checkout, _promote.go a chat becoming a lead.

apps/desktop/*.go: the engine, and its windows
  # The engine is the app: sessions, agents, terminals, git, files, dictation, computer use.
  # It never touches a window. What only a screen can do is in native_*.go (!engine), the
  # one part that uses Wails: windows, menus, the notch, bots' faces, global keys and the
  # built-in browser. The engine asks for it through the few calls in app_shell.go, each
  # written twice: native_*.go does it, native_none.go (engine) does nothing.
  # A launch nobody clicked (a dev build, a restart into an update) never comes to the front,
  # and waits in the Dock while another app is full screen (native_window_place.go).
  # -tags engine builds it alone: for the user's other machines, and with "pages" too it
  # serves the page to a browser (`pnpm engine`). TestTheEngineKnowsNoWindows fails if it
  # comes to need Wails. Run `go test -tags engine .` beside the usual.

packages/ui/src/engine/, and the apps that show the page
  # The page is one, and knows neither Wails nor which app it is in (engine.test.ts). An app
  # is its HTML files, an entry for each that sets the link to the engine before importing
  # @qterm/ui/main, and a vite.config.ts of qtermPages (packages/ui/build/vite.ts).
  #   apps/desktop/frontend: window.ts and notchWindow.ts over Wails (wailsLink.ts, the only
  #     file that knows it), browser.ts over a socket (socketLink.ts) for a browser on this Mac.
  #   apps/remote: the same socket. Only development has an engine behind it so far:
  #     `pnpm engine`, then `pnpm dev:remote` with the #key=... of the address it printed.
  # UI goes in packages/ui, never in an app. The rest calls through the bindings and EventsOn.
  # What only the Mac's window can show asks inMacApp() and has something else to offer, or
  # isn't drawn. The bindings (@bindings/) are generated from the Go code and stay with it, in
  # apps/desktop/frontend/bindings: Wails writes nowhere else.

packages/ui/src/lib/narrow.ts, app/followNarrow.ts, lib/phoneLayout.ts, lib/longPress.ts
  # The page on a phone. Up to 600px wide it is narrow: one pane (the tree stays split),
  # the sidebars over it (lib/sidebarRoom), no strip of tabs, NarrowTopBar. By width, never by
  # device, and no Mac window gets that small. Say it with `narrow:` classes, or useNarrow()
  # where another thing is drawn; what a finger needs is `pointer-coarse:` and isTouch().
  # One component for both, not a phone's copy. New UI: nothing that only shows on hover
  # (a row's actions are its context menu, with a TouchMenuButton), 40px to hit (a control
  # of a standard height, h-6 to h-8, gets that by itself), no fixed width over 320px, and
  # what goes somewhere from a sidebar calls pickedFromSidebar(). What a phone has open is
  # kept on it: save a layout only through the calls in phoneLayout.ts (App.js stands them in).

apps/desktop/internal/hostlink/, app_door.go, app_web.go, app_calls.go
  # Driving the engine from outside. hostlink is the protocol and both its ends (frames.ts
  # is the page's), and knows nothing of what carries it. Three doors use it: app_door.go for
  # the user's other computers, over ssh, and app_web.go for a browser on this one
  # (internal/webdoor: a key for one opening, this computer only). Whoever gets in can do
  # all the user can, approvals included, so neither lets in a program that just happens to
  # run here: internal/sshdoor takes only what came over ssh.
  # A third, for the user's phone and other devices: app_phone.go, internal/phonedoor. Their own
  # Tailscale brings them to it (`tailscale serve`, never `funnel`, and only our own entry is ever
  # touched), and webdoor.Outside says who gets in: the owner's Tailscale login, and a token the
  # device got for a key shown as a QR code. Who gets in is said in the app's own window alone
  # (ownWindowOnly): no door, agent tool, agent setting or extension may have a way to it. Tests
  # stand in for Tailscale with internal/tailnet/tailnettest.
  # Every page's calls go through answerPage (app_calls.go), which adds what the machines
  # have. a.emit reaches pages and other computers; what came from one of those goes out
  # with emitHere, or two that show each other echo for ever.
  # A machine without the app gets the engine alone. Installing the app there takes over
  # its sessions and removes it (takeInHost).

apps/desktop/internal/machines/, app_machines.go, packages/ui/src/features/machines/
  # The user's other computers over their own ssh: installing the host, staying connected,
  # and sending each window call to where its session or project is (route.go). Neither the
  # page nor the app's code asks where that is: ids are unique, a path there is
  # "/@devbox/home/me/api" and its Home is "home@devbox" (names.go, lib/machineNames.ts).
  # A new call that lists everything joins the lists in Together; one that answers with a
  # path under a new field name gets it in pathFields; a new event a session raises gets a
  # place in passedOn. Out of reach never means stopped: don't restart its work here.
  # One that doesn't know this Mac is let in with its password, typed to the user's own ssh
  # over a terminal made for it (allow.go): never in an argument, the environment or a file.
  # The sidebar, the rail and pickers list projects by computer (projectSections), this Mac
  # first; nothing starts on another machine unless it was picked.
  # A machine's page in Settings is the same panels this Mac's pages are, told which computer
  # to ask (callOn in lib/onMachine.ts, MachineCall): ProvidersPanel does both. A call that
  # names a session or project finds its way by itself and needs none of that.
  # A server running there is opened at localhost here (forward.go, app_machine_ports.go): an
  # ssh of its own per port, on this computer's loopback only, taken up again with the
  # connection. A localhost link in a session there means that machine's: pass the session's
  # folder to openWebLink. What runs there is found by internal/openports.
  # The user can keep one out of the sidebar (its menu, Machines): only the list, never the
  # connection or what runs there. What lists by sidebar order goes by listedPlaces.
  # While one can't be reached, what is on it says so in place (useSessionAway, useAwayMachine,
  # MachineAwayBar, MachineAwayMenuItems): what can't be done is off or not offered, and what
  # the user writes is kept. Never let it be found out from a failed call.
  # Hosts are published with the release and downloaded when first needed (hosts.go); the
  # app carries only their checksums.

apps/desktop/app_worktree_cleanup.go, internal/git/worktree_state.go, packages/ui/src/features/worktrees/
  # Going through worktrees to remove (Settings, Worktrees), and rules that do it hourly, off
  # until the user says. What git knows of one is worktree_state.go: it never fetches or writes,
  # and what it can't tell is an error, which keeps the worktree. What goes by itself goes
  # through RemoveWorktree, never forced, looked at again right before; a new reason to keep
  # one is a line in worktreeRow, which the page shows too. Branches are never deleted.

apps/desktop/internal/browser/
  # The built-in browser: tabs, logs, notes, passwords; webkit/ is its native pages.
  # What an agent does in a tab is drawn over the page (presence.go), never into it.
  # While it uses one the page stays awake wherever it is (hold.go): visible to itself,
  # never slowed, still drawn. webkit/ does that by keeping it in a window nobody sees.
  # A page that was hidden since the agent's last call is said so in the next result.

apps/desktop/internal/notch/
  # what the notch shows and when (no windows); panel/ is its native windows.
  # Its page is frontend/notch.html + features/notch: it must not import the app.

apps/desktop/internal/sessionsearch/
  # What was said in every session, prompts and replies only, for the search
  # across sessions and the sidebar's. app_session_index.go keeps it in step.
  # Never log what is in it.

apps/desktop/app_agent_accounts.go, internal/agentcli/core/accounts.go, packages/ui/src/features/agent-accounts/
  # Several accounts of one agent at once. Each past the CLI's own login is a folder the CLI
  # is pointed at (<data>/accounts/<agent>/<id>), linked to the user's own one for what the
  # adapter lists as shared: setup and conversations, never a login or a company's policy.
  # An agent that can does it by implementing core.AccountKeeper. A session keeps its account
  # (SessionMeta.AccountID, "" is the own login); new ones get the one in use. Whatever starts
  # a CLI for a session asks readyAccount for its environment. Limits, and what is wrong with
  # an agent, are an account's (agentpick.Key). Never move a session to another account
  # without the user saying so, a used up plan included.

apps/desktop/internal/sharedmcp/, app_shared_mcp*.go
  # MCP servers the user adds and signs in to once, for every agent. An agent is never given
  # the real one: it starts this app's binary (`mcp-run <id>`, run.go), which runs the command
  # (stdio.go) or carries the calls over HTTP (bridge.go, oldsse.go) with the keys and the
  # sign-in (auth.go, oauth.go, signin.go). Those stay in <data>/shared-mcp, 0600: never in an
  # agent's files, an argument, a log or an error (Said, hidden), and a page gets a key's name
  # with its value empty. Each agent has a process per server, so a token is renewed under the
  # file's lock, and kept before it is used. Chats get them in acpMCPServers; a terminal's
  # command does where the adapter is a core.MCPTaker. A server the agent has itself under the
  # same name wins. Changes are for sessions that start after them.

apps/desktop/internal/agentusage/
  # token totals and plan limits: one Source per agent (source.go), kept live by Service

apps/desktop/internal/appext/
  # app extensions: manifest, install, background scripts, host API (host*.go).
  # guide.md is what agents build from: a change to the API changes it too.
  # An extension already out there must keep working: add names, don't rename.
  # Drawn by features/extensions; only the main window takes their ui.* calls

apps/desktop/internal/repofiles/
  # files read live from this repo's main branch: the extension catalog, the doodles

apps/desktop/internal/doodles/
  # which doodle is out, by its dates, and its sandboxed page

apps/desktop/internal/update/
  # GitHub Release check, background DMG download, restart to apply (idle or asked).
  # service.go owns the state; background checks and downloads never speak up:
  # words are for a check the user asked for (features/updates/appUpdate.tsx)

apps/web/
  app/           # Next.js App Router (layout, page, metadata)
  components/    # marketing sections (one component per file)
  lib/           # site copy, URLs, class helpers

.github/workflows/
  release.yml    # tag v* or workflow_dispatch: build macOS DMGs, changelog notes, GitHub Release
.github/scripts/
  release-notes.sh  # What's Changed since the prior release (changelog only)
```

App code talks to **agentcli** (not CLI paths). Resume = `adapter.Resume(id)` → open PTY → type command.

Install with `pnpm install` at the repo root. Desktop: `pnpm dev` (sets `WAILS_EXP_USE_WAKE=1` and runs `wails3 dev` in `apps/desktop`) or `cd apps/desktop && WAILS_EXP_USE_WAKE=1 wails3 dev`. The engine with the page in a browser, no app: `pnpm engine`. Marketing site: `pnpm dev:web` from the repo root.

## Releases

GitHub Release notes and the in-app Updates UI come from the same changelog body (no static download blurb).

- **Version source of truth** — `apps/desktop/wails.json` → `info.productVersion`. The release workflow refuses a tag that does not match it.
- **Bump when shipping** — if the change should reach users via GitHub Releases / in-app update, bump the patch (or minor) in `wails.json` in its own commit: `chore: bump version to X.Y.Z`. Do not leave user-facing work on an already-published version.
- **Merge to main ships** — pushing `productVersion` to `main` (when that release does not exist yet) triggers `.github/workflows/release.yml`, which builds the DMG and publishes notes via `release-notes.sh`.
- **Commits and PR titles feed the changelog** — release notes are auto-generated from merged PRs since the previous tag, or from the `feat`, `perf` and `fix` commits when there were no PRs. Prefer clear conventional titles that read well in What's Changed, for example `feat(updates): …`, `fix(notify): …`, `chore: bump version to …`. Avoid noisy merge-only or vague titles when they will be the only changelog line.
- **One logical change per commit / PR** when practical so each What's Changed entry is understandable on its own.

## Rules

- **One component per file.**
- **Split by feature** — keep related UI under `features/<name>/` with an `index.ts` barrel.
- **Keep App thin** — bootstrap, hotkeys, and actions live in dedicated modules under `app/`.
- **Store by concern** — types / store / prefs / theme / splits are separate; public API is `@/store/ui`.
- **Shared logic in `lib/`** — reusable domain helpers (e.g. `focusSession`, close/delete), not buried in components.
- **Abstraction in balance** — extract when it aids reuse or clarity; avoid deep indirection and premature abstraction.
- **Reusability** — shared UI pieces (settings rows, pane chrome bits) are standalone components; don’t duplicate.
- **Scalability** — new screens/features get their own folder; don’t grow monolith files.
- Match existing naming, `@/` imports, and Wails path depth from the feature folder.
- Stay on task — no drive-by refactors or unsolicited docs.
- **Saved data moves by migration.** Renaming or reshaping anything saved is a new step at the end of `migrations` (`internal/config/migrations.go`), in the same commit. Each runs once, in order, at launch. Never edit, reorder or remove one that shipped, and don't read old names anywhere else.
- **Defaults live once** — app defaults are named constants in `store/defaults.ts` (TS) and `internal/config` (Go). Callers use clamp helpers / `currentScope()` — never re-literal `12`, `240`, `100`, or `"_default"`.
- **No em dashes in user-facing copy.** Do not use the em dash character (U+2014, `—`) in the marketing site, README product text, titles, or UI strings. Use a period, comma, or colon instead.
