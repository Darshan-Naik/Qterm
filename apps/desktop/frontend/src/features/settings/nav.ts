import {
  Palette,
  Bot,
  TerminalSquare,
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

export const NAV: { id: SettingsPage; label: string; icon: typeof Palette; keywords: string }[] = [
  { id: "account", label: "Account", icon: UserRound, keywords: "account name photo profile avatar" },
  { id: "appearance", label: "Appearance", icon: Palette, keywords: "theme dark light system zoom scale footer sidebar icons login startup launch" },
  { id: "permissions", label: "Permissions", icon: ShieldCheck, keywords: "permissions macos accessibility screen microphone camera lid awake privacy computer dictation speech" },
  { id: "terminal", label: "Terminal", icon: TerminalSquare, keywords: "font shell size notify command finished" },
  { id: "shortcuts", label: "Shortcuts", icon: Keyboard, keywords: "hotkey keybinding keyboard chord remap rebind global visor show hide quick entry zen usage dictation" },
  { id: "snippets", label: "Snippets", icon: TextQuote, keywords: "snippet shortcut command expand paste insert keyword" },
  { id: "agent", label: "Agent", icon: Bot, keywords: "cli hooks mcp plugin skills marketplace extension tools notify badge dock" },
  { id: "teams", label: "Teams", icon: Users, keywords: "team roles lead planner builder reviewer tester gate pause hire" },
  { id: "instructions", label: "Instructions", icon: ScrollText, keywords: "instructions system prompt standing notes every agent" },
  { id: "memory", label: "Memory", icon: Brain, keywords: "memory remember agent bot notes standing instructions" },
  { id: "extensions", label: "Extensions", icon: Puzzle, keywords: "extension plugin titlebar sidebar mcp host approve reload install" },
  { id: "updates", label: "Updates", icon: Download, keywords: "version download release github installer dmg upgrade" },
];
