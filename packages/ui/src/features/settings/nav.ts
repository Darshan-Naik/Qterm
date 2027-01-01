import {
  Bot,
  Brain,
  Download,
  FolderTree,
  Globe,
  Keyboard,
  Palette,
  Plug,
  Puzzle,
  ScrollText,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  TerminalSquare,
  TextQuote,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { SettingsPage } from "@/store/ui";

/**
 * What a page is about: the app itself, the agents and what they are told, what
 * the user works in, and the computers it all runs on.
 */
export type SettingsNavGroup = "app" | "agents" | "workspace" | "system";

export type SettingsNavItem = {
  id: SettingsPage;
  label: string;
  /** Under the page's title. */
  description: string;
  group: SettingsNavGroup;
  icon: LucideIcon;
  /** What else someone might type to find the page. Its settings have their own. */
  keywords: string;
};

/** Every page of Settings, in the order they are listed. */
export const NAV: SettingsNavItem[] = [
  { id: "general", label: "General", description: "App basics, alerts, bots and power.", group: "app", icon: SlidersHorizontal, keywords: "preferences basics" },
  { id: "appearance", label: "Appearance", description: "Theme, layout, size and motion.", group: "app", icon: Palette, keywords: "look style" },
  { id: "shortcuts", label: "Shortcuts", description: "Click a shortcut's keys to rebind it.", group: "app", icon: Keyboard, keywords: "keyboard hotkeys keybindings keys chord remap rebind" },
  { id: "account", label: "Account", description: "Your name and photo.", group: "app", icon: UserRound, keywords: "profile avatar picture" },
  { id: "agent", label: "Providers", description: "The agents on this Mac, and more to install.", group: "agents", icon: Bot, keywords: "agents cli models claude codex antigravity gemini cursor grok hooks plugins skills marketplace tools sign in" },
  { id: "mcp", label: "MCP servers", description: "Add a server once, sign in once, and every agent can use it.", group: "agents", icon: Plug, keywords: "tools connectors integrations oauth share" },
  { id: "instructions", label: "Instructions", description: "What you want every agent told.", group: "agents", icon: ScrollText, keywords: "system prompt rules standing" },
  { id: "memory", label: "Memory", description: "What each agent carries between conversations.", group: "agents", icon: Brain, keywords: "remember notes" },
  { id: "orchestrators", label: "Orchestrators", description: "The roles an orchestrator's lead hires from.", group: "agents", icon: Users, keywords: "team roles lead planner builder reviewer tester" },
  { id: "terminal", label: "Terminal", description: "The shell, its text and its alerts.", group: "workspace", icon: TerminalSquare, keywords: "console" },
  { id: "browser", label: "Browser", description: "Links, sign-ins and extensions of the built-in browser.", group: "workspace", icon: Globe, keywords: "web" },
  { id: "snippets", label: "Snippets", description: "Saved commands and prompts, a click or a key away.", group: "workspace", icon: TextQuote, keywords: "quick commands insert paste" },
  { id: "worktrees", label: "Worktrees", description: "Clear out the ones you are done with, or have it done for you.", group: "workspace", icon: FolderTree, keywords: "git branch cleanup clean up delete prune disk space" },
  { id: "extensions", label: "Extensions", description: "Themes, panels and tools added to the app itself.", group: "workspace", icon: Puzzle, keywords: "addons plugins install catalog" },
  { id: "machines", label: "Machines", description: "Where your sessions run, and where you can use them from.", group: "system", icon: Server, keywords: "remote ssh server vm cloud computer host devbox web page" },
  { id: "permissions", label: "Permissions", description: "What macOS has to allow for each feature.", group: "system", icon: ShieldCheck, keywords: "privacy access" },
  { id: "updates", label: "Updates", description: "Qterm and your installed agent CLIs.", group: "system", icon: Download, keywords: "version download release changelog upgrade" },
];

export function settingsNavItem(id: SettingsPage): SettingsNavItem {
  return NAV.find((n) => n.id === id) ?? NAV[0];
}
