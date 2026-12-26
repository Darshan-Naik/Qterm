import { ALL_PROVIDERS, CHAT_PROVIDER_COUNT, PROVIDER_COUNT } from "./providers";

export const SITE = {
  name: "Qterm",
  version: "2.5",
  tagline: "One calm Mac workspace for every coding agent.",
  description: `Native Go and Wails speed without Electron bloat. Run ${PROVIDER_COUNT} coding agents including Claude Code, Codex, Antigravity, OpenCode, GitHub Copilot, Gemini, Cursor, and Grok with dual-mode chat, terminals, MacBook notch replies, live team graphs, LSP diff reviews, and a built-in browser.`,
  seoTitle: "Qterm 2.5: Fast Native AI Agent Workspace for Mac",
  seoDescription: `Qterm 2.5 is a fast native agent harness for Mac built on Go and Wails v3. Run ${PROVIDER_COUNT} coding agents (${CHAT_PROVIDER_COUNT} in chat and terminal) with steering, MacBook notch companion, live usage meters, team graphs, inline diff review, built-in browser, and extensions.`,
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
  { href: "/#providers", label: "Agents" },
  { href: "/#features", label: "Features" },
  { href: "/#workspace", label: "Workspace" },
  { href: "/agent-terminal", label: "Agent harness" },
  { href: "/contributors", label: "Contributors" },
  { href: "/#download", label: "Download" },
] as const;

export const SUPPORTED_AGENTS = ALL_PROVIDERS;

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
    title: "Projects, worktrees, and New tab",
    visual: "projects" as const,
    body: "Organize repos, isolated git worktrees, and pinned tabs in a quiet left rail. Start any chat or terminal-only agent from a unified New tab with dropped files.",
  },
  {
    title: "Steering, /btw side chat, and handoff",
    visual: "chat" as const,
    body: "Steer mid-turn or queue follow-ups, ask quick /btw side questions without interrupting, and switch models or providers mid-thread with remembered defaults.",
  },
  {
    title: "Live orchestrators and standing bots",
    visual: "orchestrators" as const,
    body: "Open multi-agent orchestrator teams as workspace tabs with live message sparks, drag-to-relay, voice dictation to members, and standing desktop bots.",
  },
  {
    title: "Editor, LSP, diff review, and PRs",
    visual: "review" as const,
    body: "Theme-synced syntax highlighting, built-in TypeScript LSP diagnostics, right-click blame and history, line-anchored diff notes, and GitHub PR queues.",
  },
  {
    title: "Browser beside chat and annotations",
    visual: "browser" as const,
    body: "Pages an agent opens appear right beside its chat. Annotate elements, sketch feedback onto snapshots, inspect Network and Console logs, and import profiles.",
  },
  {
    title: "MacBook notch and Quick Entry",
    visual: "notch" as const,
    body: "Track live agent status and notifications around the MacBook notch, reply inline with commands, skills, MCP servers, and files, or capture Quick Entry screenshots from any app.",
  },
  {
    title: "Live usage, skills, and MCP chips",
    visual: "usage" as const,
    body: "Monitor live token totals, context meters, and provider plan windows across agents. Attach skills and MCP servers right in the composer with one-click CLI installs and updates.",
  },
  {
    title: "Scheduled automations and scripts",
    visual: "automations" as const,
    body: "Run recurring prompts on cron schedules as first-class tabs under each project, inspect background extension runs, and trigger project scripts from the command palette.",
  },
  {
    title: "Extensions, unified themes, and windows",
    visual: "windows" as const,
    body: "Install app extensions and custom themes unified across editor, terminal, and UI, customize global shortcuts, and undock sessions, diffs, or browser tabs into native Mac windows.",
  },
] as const;

export const QUIET_POINTS = [
  "One left rail for Home, projects, worktrees, automations, bots, and orchestrators",
  "Split panes, persistent pinned tabs, and a split bottom terminal drawer",
  "MacBook notch companion with live status and inline reply box from any desktop space",
  "Customizable global shortcuts and universal Cmd+F across editor, diff, chat, terminal, browser, and PRs",
] as const;

export const WORKSPACE_POINTS = [
  {
    title: "42 agents, one calm workflow",
    body: "Use native adapters, ACP chat providers, and terminal CLIs side by side. Each agent remembers its last mode, model, and effort while tracking live usage and updates.",
  },
  {
    title: "Review and preview in flow",
    body: "Check built-in LSP diagnostics, attach inline notes to diff lines, queue GitHub PR review threads, and inspect the live page an agent opened right beside its chat.",
  },
  {
    title: "Notch, voice, and global shortcuts",
    body: "Reply from the MacBook notch with slash commands and @files, dictate into chat or team members, capture Quick Entry screenshots, and remap every global hotkey.",
  },
] as const;

export const FOOTER_LINKS = [
  { href: "/#providers", label: "Agents" },
  { href: "/#features", label: "Features" },
  { href: "/agent-terminal", label: "Agent harness" },
  { href: "/contributors", label: "Contributors" },
  { href: "/#download", label: "Download" },
] as const;
