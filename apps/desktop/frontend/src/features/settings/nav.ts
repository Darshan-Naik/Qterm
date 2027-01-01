import {
  Bot,
  Brain,
  Download,
  Globe,
  Keyboard,
  Palette,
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

export type SettingsNavGroup = "app" | "agents" | "tools";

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
  { id: "updates", label: "Updates", description: "Qterm and your installed agent CLIs.", group: "app", icon: Download, keywords: "version download release changelog upgrade" },
  { id: "account", label: "Account", description: "Your name and photo.", group: "app", icon: UserRound, keywords: "profile avatar picture" },
  { id: "appearance", label: "Appearance", description: "Theme, layout, size and motion.", group: "app", icon: Palette, keywords: "look style" },
  { id: "permissions", label: "Permissions", description: "What macOS has to allow for each feature.", group: "app", icon: ShieldCheck, keywords: "privacy access" },
  { id: "shortcuts", label: "Shortcuts", description: "Click a shortcut's keys to rebind it.", group: "app", icon: Keyboard, keywords: "keyboard hotkeys keybindings keys chord remap rebind" },
  { id: "snippets", label: "Snippets", description: "Saved commands and prompts, a click or a key away.", group: "app", icon: TextQuote, keywords: "quick commands insert paste" },
  { id: "extensions", label: "Extensions", description: "Themes, panels and tools added to the app itself.", group: "app", icon: Puzzle, keywords: "addons plugins install catalog" },
  { id: "agent", label: "Providers", description: "The agents on this Mac, and more to install.", group: "agents", icon: Bot, keywords: "agents cli models claude codex antigravity gemini cursor grok hooks mcp plugins skills marketplace tools sign in" },
  { id: "machines", label: "Machines", description: "Other computers your sessions can run on.", group: "agents", icon: Server, keywords: "remote ssh server vm cloud computer host devbox" },
  { id: "instructions", label: "Instructions", description: "What you want every agent told.", group: "agents", icon: ScrollText, keywords: "system prompt rules standing" },
  { id: "memory", label: "Memory", description: "What each agent carries between conversations.", group: "agents", icon: Brain, keywords: "remember notes" },
  { id: "orchestrators", label: "Orchestrators", description: "The roles an orchestrator's lead hires from.", group: "agents", icon: Users, keywords: "team roles lead planner builder reviewer tester" },
  { id: "browser", label: "Browser", description: "Links, sign-ins and extensions of the built-in browser.", group: "tools", icon: Globe, keywords: "web" },
  { id: "terminal", label: "Terminal", description: "The shell, its text and its alerts.", group: "tools", icon: TerminalSquare, keywords: "console" },
];

export function settingsNavItem(id: SettingsPage): SettingsNavItem {
  return NAV.find((n) => n.id === id) ?? NAV[0];
}
