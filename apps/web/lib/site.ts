import { PROVIDER_COUNT } from "./providers";

export const SITE = {
  name: "Qterm",
  tagline: "One app for your coding agents, wherever they run.",
  /** Under the headline. Claude Code and Codex are two of the count. */
  description: `Run Claude Code, Codex and ${PROVIDER_COUNT - 2} more agents side by side, on macOS, Linux, Windows, or your other computers over your own SSH. You keep the subscriptions you already pay for.`,
  seoTitle: "Qterm: One App for All Your Coding Agents on macOS, Linux & Windows",
  seoDescription: `Run Claude Code, Codex and ${PROVIDER_COUNT - 2} more coding agents in one native app on macOS, Linux and Windows, or on your other computers over SSH. Free, open source, no token markup.`,
  github: "https://github.com/Darshan-Naik/Qterm",
  sponsors: "https://github.com/sponsors/Darshan-Naik",
  repo: "Darshan-Naik/Qterm",
  url: "https://qterm.in",
  website: "https://darshannaik.com",
  releases: "https://github.com/Darshan-Naik/Qterm/releases/latest",
  author: "Darshan Naik",
} as const;

/** The repo's install scripts, which every release carries. /install and /install.ps1 lead to them (next.config.ts). */
export const INSTALL_SCRIPT = `${SITE.releases}/download/install.sh`;
export const INSTALL_SCRIPT_WINDOWS = `${SITE.releases}/download/install.ps1`;

export const INSTALL_COMMAND = `curl -fsSL ${SITE.url}/install | bash`;
export const INSTALL_COMMAND_WINDOWS = `irm ${SITE.url}/install.ps1 | iex`;

export function siteUrl() {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL;
  if (explicit) return explicit.replace(/\/$/, "");
  if (process.env.NODE_ENV === "development") return "http://localhost:3000";
  return SITE.url;
}

export const NAV = [
  { href: "/#machines", label: "Machines" },
  { href: "/#providers", label: "Agents" },
  { href: "/#teams", label: "Teams" },
  { href: "/#features", label: "Features" },
  { href: "/agent-terminal", label: "Agent harness" },
  { href: "/contributors", label: "Contributors" },
] as const;

export const MACHINE_POINTS = [
  {
    title: "Your SSH, nothing of ours in between",
    body: "Add a Linux box or another Mac by its address, from your SSH config, or from your Tailscale network. There is no server of ours.",
  },
  {
    title: "Set up from your Mac",
    body: "Type the password once if it doesn't know your Mac yet. It isn't saved. Then install agents there and sign in to them from the app.",
  },
  {
    title: "Sessions carry on",
    body: "Agents there keep working when your Mac sleeps or the connection drops. Projects are listed by computer.",
  },
  {
    title: "Its servers, on your localhost",
    body: "Open a dev server running there at localhost here, from the machine's page or by clicking a link in a session.",
  },
] as const;

export const PLACES = [
  {
    title: "On this Mac",
    body: "The native app, with the notch, global shortcuts and a built-in browser.",
  },
  {
    title: "In a browser on this Mac",
    body: "Open the same Qterm in a browser tab, with the same sessions.",
  },
  {
    title: "From your other computers",
    body: "Add this Mac in Qterm there to see and run the sessions here. It needs Remote Login on.",
  },
] as const;

export const FEATURES = [
  {
    title: "Review and pull requests",
    visual: "review" as const,
    body: "Read diffs with diagnostics and blame, leave notes on lines, and send them to the agent. Commit messages come from the agent and model you choose.",
  },
  {
    title: "Worktrees, and cleaning them up",
    visual: "worktrees" as const,
    body: "Give a task its own branch. See which worktrees are merged, unchanged or unused, remove several, or set rules. Branches are never deleted.",
  },
  {
    title: "Chat or terminal",
    visual: "chat" as const,
    body: "Use an agent's own terminal, or a chat view where you can queue or steer, ask a /btw side question, and hand off to another agent.",
  },
  {
    title: "A browser your agent can use",
    visual: "browser" as const,
    body: "Pages open beside the chat. Annotate elements, sketch on a snapshot, and read the Network and Console logs.",
  },
  {
    title: "The notch and Quick Entry",
    visual: "notch" as const,
    body: "See who is working or waiting, and reply from the MacBook notch. Send a prompt with a screenshot from any app.",
  },
  {
    title: "Usage and plugins",
    visual: "usage" as const,
    body: "Watch tokens, context and plan limits. Install and update agent CLIs and their plugins from the app.",
  },
  {
    title: "Agents can run the app",
    visual: "control" as const,
    body: "Ask an agent to open a session, hand work to another agent, schedule a run or change a setting. Scripts in a pane can use the q-term command.",
  },
  {
    title: "Keys, files and panels",
    visual: "palette" as const,
    body: "Jump anywhere with ⌘⇧P, find with ⌘F, split the bottom panel to any side, and read PDFs next to your code.",
  },
  {
    title: "Extensions, themes and windows",
    visual: "windows" as const,
    body: "Add tools and themes from the catalog, remap shortcuts, and pull sessions or diffs into windows of their own.",
  },
] as const;

export const FOOTER_LINKS = [
  { href: "/#machines", label: "Machines" },
  { href: "/#providers", label: "Agents" },
  { href: "/#features", label: "Features" },
  { href: "/agent-terminal", label: "Agent harness" },
  { href: "/contributors", label: "Contributors" },
  { href: "/#download", label: "Install" },
] as const;
