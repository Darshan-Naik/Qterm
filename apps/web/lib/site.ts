export const SITE = {
  name: "Qterm",
  tagline: "A fast native agent harness.",
  description:
    "Projects, sessions, chat and terminal, bots, git, files, browser, and extensions in one quiet Mac workspace.",
  seoTitle: "Qterm: Fast Native Agent Harness for Mac",
  seoDescription:
    "Qterm is a fast native agent harness for Mac. Projects and sessions, chat plus terminal, bots and teams, git and files, browser, extensions, and multi-window.",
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
  { href: "/contributors", label: "Contributors" },
  { href: "/#download", label: "Download" },
] as const;

export const FEATURES = [
  {
    title: "Projects and sessions",
    visual: "projects" as const,
    body: "Map folders as projects. Nest sessions, worktrees, and bots in a calm left rail so parallel work stays readable.",
  },
  {
    title: "Chat and terminal together",
    visual: "chat" as const,
    body: "Steer agents in chat without losing the shell. Dual-mode keeps context in one place instead of bouncing between windows.",
  },
  {
    title: "Tools when you need them",
    visual: "tools" as const,
    body: "Git, files, browser, and extensions live in a single right panel, toggled from the top bar. Browser opens from the chrome, not a second rail.",
  },
  {
    title: "Native multi-window",
    visual: "windows" as const,
    body: "Built on Wails v3 for a light Mac app. Undock review, prompts, and overlays when they help. Keep the main workspace quiet.",
  },
] as const;

export const QUIET_POINTS = [
  "Left rail for projects, sessions, worktrees, and bots",
  "Top bar with back and forward, no brand chrome",
  "One tools panel for files, git, extensions, and session",
  "Bottom bar for status without crowding the work",
] as const;

export const WORKSPACE_POINTS = [
  {
    title: "Bots and teams",
    body: "Spin up bots, group them into teams, and steer parallel workers without a dashboard of clutter.",
  },
  {
    title: "Git and files",
    body: "Review diffs, browse the tree, and keep path context next to the session that owns the change.",
  },
  {
    title: "Browser and extensions",
    body: "Open the in-app browser from the top bar. Extend the harness with slots that stay out of the typing path.",
  },
] as const;

export const FOOTER_LINKS = [
  { href: "/contributors", label: "Contributors" },
  { href: "/agent-terminal", label: "Agent harness" },
] as const;
