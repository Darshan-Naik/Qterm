import {
  Palette,
  Bot,
  TerminalSquare,
  Globe,
  Keyboard,
  TextQuote,
  Download,
  Puzzle,
  Brain,
  Users,
  ScrollText,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import type { SettingsPage } from "@/store/ui";

export type SettingsNavGroup = "agents" | "general" | "tools";

export const NAV: {
  id: SettingsPage;
  label: string;
  group: SettingsNavGroup;
  icon: typeof Palette;
  keywords: string;
}[] = [
  { id: "account", label: "Account", group: "general", icon: UserRound, keywords: "account name photo profile avatar" },
  { id: "appearance", label: "Appearance", group: "general", icon: Palette, keywords: "theme dark light system zoom scale footer sidebar icons login startup launch notch" },
  { id: "permissions", label: "Permissions", group: "general", icon: ShieldCheck, keywords: "permissions macos accessibility screen microphone camera lid awake privacy computer dictation speech" },
  { id: "shortcuts", label: "Shortcuts", group: "general", icon: Keyboard, keywords: "hotkey keybinding keyboard chord remap rebind global visor show hide quick entry zen usage dictation" },
  { id: "snippets", label: "Snippets", group: "general", icon: TextQuote, keywords: "snippet shortcut command expand paste insert keyword" },
  { id: "agent", label: "Providers", group: "agents", icon: Bot, keywords: "providers agent cli models claude codex antigravity gemini cursor hooks mcp plugin skills tools notify badge dock" },
  { id: "orchestrators", label: "Orchestrators", group: "agents", icon: Users, keywords: "team roles lead planner builder reviewer tester gate pause hire" },
  { id: "instructions", label: "Instructions", group: "agents", icon: ScrollText, keywords: "instructions system prompt standing notes every agent" },
  { id: "memory", label: "Memory", group: "agents", icon: Brain, keywords: "memory remember agent bot notes standing instructions" },
  { id: "browser", label: "Browser", group: "tools", icon: Globe, keywords: "browser web links open url built-in shift click" },
  { id: "terminal", label: "Terminal", group: "tools", icon: TerminalSquare, keywords: "font shell size notify command finished" },
  { id: "extensions", label: "Extensions", group: "tools", icon: Puzzle, keywords: "extension plugin titlebar sidebar mcp host approve reload install" },
  { id: "updates", label: "Updates", group: "tools", icon: Download, keywords: "version download release github installer dmg upgrade" },
];
