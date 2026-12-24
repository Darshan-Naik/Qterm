export const SITE = {
  name: "Qterm",
  version: "2.0",
  tagline: "One calm Mac workspace for every coding agent.",
  description:
    "Native Go and Wails speed without Electron bloat. Run Claude Code, Codex, Antigravity, Gemini, Cursor, and Grok side by side with chat, terminals, live team graphs, diff reviews, and a built-in browser.",
  seoTitle: "Qterm 2.0: Fast Native AI Agent Workspace for Mac",
  seoDescription:
    "Qterm 2.0 is a fast native agent harness for Mac built on Go and Wails. Run Claude Code, Codex, Antigravity, Gemini, Cursor, and Grok with chat and terminal, live team graphs, inline diff review, built-in browser, and extensions.",
  github: "https://github.com/Darshan-Naik/Qterm",
  sponsors: "https://github.com/sponsors/Darshan-Naik",
  repo: "Darshan-Naik/Qterm",
  url: "https://qterm.darshannaik.com",
  website: "https://darshannaik.com",
  releases: "https://github.com/Darshan-Naik/Qterm/releases/latest",
  author: "Darshan Naik",
} as const;

export const MAC_ASSET = "Qterm-macos-arm64.dmg";

export function siteUrl() {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL;
  if (explicit) return explicit.replace(/\/$/, "");
  if (process.env.NODE_ENV === "development") return "http://localhost:3000";
  return SITE.url;
}

export const NAV = [
  { href: "/#features", label: "Features" },
  { href: "/#workspace", label: "Workspace" },
  { href: "/agent-terminal", label: "Agent harness" },
  { href: "/contributors", label: "Contributors" },
  { href: "/#download", label: "Download" },
] as const;

export const SUPPORTED_AGENTS = [
  { id: "claude", name: "Claude Code", icon: "/agents/claude.png" },
  { id: "codex", name: "Codex", icon: "/agents/codex.png" },
  { id: "agy", name: "Antigravity", icon: "/agents/agy.png" },
  { id: "gemini", name: "Gemini CLI", icon: "/agents/gemini.png" },
  { id: "cursor", name: "Cursor", icon: "/agents/cursor.png" },
  { id: "grok", name: "Grok", icon: "/agents/grok.png" },
] as const;

export const PERFORMANCE_PILLARS = [
  {
    eyebrow: "Native Go + Wails v3",
    title: "Fast without Electron weight",
    body: "System WebKit and a single Go backend keep memory low, launches crisp, and fans silent during long sessions.",
  },
  {
    eyebrow: "FSEvents + In-Process Index",
    title: "Instant files, symbols, and search",
    body: "Native macOS file watching, parallel walks, and in-process .gitignore filtering make Quick Open feel immediate.",
  },
  {
    eyebrow: "Zero-Lag PTY Path",
    title: "Built for streaming output",
    body: "Terminal output bypasses React state completely. Switch tabs, split drawers, and scroll huge logs without stutter.",
  },
] as const;

export const FEATURES = [
  {
    title: "Projects, worktrees, and pinned tabs",
    visual: "projects" as const,
    body: "Group folders, isolated git worktrees, and sessions in a quiet left rail. Pin session and file tabs so bulk closes never interrupt active work.",
  },
  {
    title: "Chat, terminal, and in-place handoff",
    visual: "chat" as const,
    body: "Steer in rich chat with live shell cards, charts, Mermaid diagrams, and voice dictation. Switch models or agents mid-thread without losing context.",
  },
  {
    title: "Live orchestrators and floating bots",
    visual: "orchestrators" as const,
    body: "Orchestrate multi-agent teams on a live Mission Control canvas with message sparks and drag-to-relay, or keep standing bots on your desktop.",
  },
  {
    title: "Editor, diff review, and pull requests",
    visual: "review" as const,
    body: "Theme-synced syntax highlighting, right-click blame and history, line-anchored diff review notes, and full GitHub PR checks and thread queues.",
  },
  {
    title: "Built-in browser and inspector",
    visual: "browser" as const,
    body: "Preview local apps beside your agent, annotate elements or sketch feedback straight into chat, inspect Network and Console logs, and import browser profiles.",
  },
  {
    title: "Extensions, MCP, and multi-window",
    visual: "windows" as const,
    body: "Install app extensions and live MCP servers, trigger Quick Entry with screenshots, and undock sessions, diffs, or browser tabs into native Mac windows.",
  },
] as const;

export const QUIET_POINTS = [
  "One left rail for Home, projects, worktrees, bots, and orchestrators",
  "Split panes, persistent file tabs, and a split bottom terminal drawer",
  "One right tools panel for files, git, pull requests, and session details",
  "Universal Cmd+F across editor, diff, chat, terminal, browser, and PRs",
] as const;

export const WORKSPACE_POINTS = [
  {
    title: "Bots, orchestrators, and schedules",
    body: "Give standing bots a soul and memory, schedule recurring session prompts, or coordinate parallel team members with live message sparks.",
  },
  {
    title: "Review without leaving flow",
    body: "Attach inline notes directly to diff lines, queue specific PR review threads, and hand the brief straight to any live or new agent session.",
  },
  {
    title: "Voice, Quick Entry, and scripts",
    body: "Dictate directly inside the composer, capture a screenshot from Quick Entry anywhere on macOS, and run project scripts from a fuzzy palette.",
  },
] as const;

export const FOOTER_LINKS = [
  { href: "/#features", label: "Features" },
  { href: "/agent-terminal", label: "Agent harness" },
  { href: "/contributors", label: "Contributors" },
  { href: "/#download", label: "Download" },
] as const;
