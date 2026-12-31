import { ALL_PROVIDERS, CHAT_PROVIDER_COUNT, PROVIDER_COUNT } from "./providers";

export const SITE = {
  name: "Qterm",
  version: "2.9",
  tagline: "One calm Mac workspace for every coding agent.",
  description: `Use the subscriptions you already pay for with zero markup. Run ${PROVIDER_COUNT} coding agents in parallel across isolated git worktrees, dual-mode chat and terminals, MacBook notch replies, live team graphs, inline diff review, and a built-in browser.`,
  seoTitle: "Qterm 2.9: Fast Native AI Agent Workspace for Mac",
  seoDescription: `Qterm 2.9 is a fast, lightweight native AI agent workspace for Mac. Use your existing subscriptions with zero markup across ${PROVIDER_COUNT} coding agents (${CHAT_PROVIDER_COUNT} in chat and terminal), isolated git worktrees, MacBook notch replies, live team graphs, inline diff review, and a built-in browser.`,
  github: "https://github.com/Darshan-Naik/Qterm",
  sponsors: "https://github.com/sponsors/Darshan-Naik",
  repo: "Darshan-Naik/Qterm",
  url: "https://qterm.darshannaik.com",
  website: "https://darshannaik.com",
  releases: "https://github.com/Darshan-Naik/Qterm/releases/latest",
  author: "Darshan Naik",
} as const;

export const MAC_ASSET = "Qterm-macos-arm64.dmg";

/** Runs the repo's install.sh, which every release carries. */
export const INSTALL_COMMAND = `curl -fsSL ${SITE.releases}/download/install.sh | bash`;

export function siteUrl() {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL;
  if (explicit) return explicit.replace(/\/$/, "");
  if (process.env.NODE_ENV === "development") return "http://localhost:3000";
  return SITE.url;
}

export const NAV = [
  { href: "/#providers", label: "Agents" },
  { href: "/#teams", label: "Teams & Bots" },
  { href: "/#features", label: "Features" },
  { href: "/agent-terminal", label: "Agent harness" },
  { href: "/contributors", label: "Contributors" },
] as const;

export const SUPPORTED_AGENTS = ALL_PROVIDERS;

export const PERFORMANCE_PILLARS = [
  {
    eyebrow: "Lightweight & Native",
    title: "Fast launch, quiet fans",
    body: "Low memory usage and instant startup keep your Mac cool and responsive even with multiple coding agents running all day.",
  },
  {
    eyebrow: "Instant Search",
    title: "Immediate files, symbols, and search",
    body: "Quick Open, live file tracking, and project-wide search stay instant across large repositories.",
  },
  {
    eyebrow: "Zero-Lag Output",
    title: "Smooth under heavy logs",
    body: "Switch tabs, split terminal drawers, and scroll massive build or test output without stutter.",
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
    body: "Open multi-agent orchestrator teams as workspace tabs with live message sparks, drag-to-relay, voice dictation to members, and standing bots that learn how you work and keep the app in order when asked.",
  },
  {
    title: "Editor, diagnostics, diff review, and PRs",
    visual: "review" as const,
    body: "Theme-synced editing that never loses unsaved text, a clickable file trail, code diagnostics, right-click blame and history, line-anchored diff notes, and GitHub PR queues.",
  },
  {
    title: "Browser beside chat and annotations",
    visual: "browser" as const,
    body: "Pages an agent opens appear right beside its chat and stay awake while it works. Annotate elements, sketch feedback onto snapshots, inspect Network and Console logs, and import profiles.",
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
    title: "Schedules and scripts",
    visual: "schedules" as const,
    body: "Run recurring prompts on cron schedules as first-class tabs under each project, inspect background extension runs, and trigger project scripts from the command palette.",
  },
  {
    title: "Extensions, unified themes, and windows",
    visual: "windows" as const,
    body: "Install app extensions from the catalog, like The Office, a 3D room where your sessions and bots work, or themes unified across editor, terminal, and UI. Customize global shortcuts, and undock sessions, diffs, or browser tabs into native Mac windows.",
  },
] as const;

export const QUIET_POINTS = [
  "One left rail for Home, projects, worktrees, schedules, bots, and orchestrators",
  "Split panes, persistent pinned tabs, and a split bottom terminal drawer",
  "MacBook notch companion with live status and inline reply box from any desktop space",
  "Customizable global shortcuts and universal Cmd+F across editor, diff, chat, terminal, browser, and PRs",
] as const;

export const WORKSPACE_POINTS = [
  {
    title: "42 agents, one calm workflow",
    body: "Run chat-ready and terminal coding agents side by side. Each agent remembers its last mode, model, and effort while tracking live usage and updates.",
  },
  {
    title: "Review and preview in flow",
    body: "Spot code diagnostics inline, attach notes directly to diff lines, queue GitHub PR review threads, and inspect the live page an agent opened right beside its chat.",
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
