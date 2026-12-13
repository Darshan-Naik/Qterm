import type { LucideIcon } from "lucide-react";
import type { FuzzyKey } from "@/lib/fuzzy";
import type { ThemeMode } from "@/store/ui";

export type PaletteCommand = {
  id: string;
  label: string;
  group: string;
  icon: LucideIcon;
  hotkey?: string;
  detail?: string;
  keywords?: string[];
  available?: boolean;
  pinned?: boolean;
  run: () => void | Promise<void>;
};

export type BotSummary = {
  id: string;
  name: string;
  purpose?: string;
  sessionId?: string;
};

export type WorktreePickTarget = {
  id: string;
  path: string;
};

export const COMMAND_KEYS: readonly FuzzyKey<PaletteCommand>[] = [
  { text: (c) => c.label },
  { text: (c) => c.keywords?.join(" "), weight: 0.7 },
  { text: (c) => c.group, weight: 0.5 },
];

export const BUILTIN_THEMES: Array<{ id: ThemeMode; label: string; keywords: string[] }> = [
  { id: "dark", label: "Theme: Dark", keywords: ["appearance", "color", "night"] },
  { id: "modern-dark", label: "Theme: Modern Dark", keywords: ["appearance", "color", "dark"] },
  { id: "light", label: "Theme: Light", keywords: ["appearance", "color", "day"] },
  { id: "system", label: "Theme: System", keywords: ["appearance", "auto", "os"] },
];
