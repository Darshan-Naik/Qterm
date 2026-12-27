import { Contrast, Monitor, Moon, MoonStar, Sun, type LucideIcon } from "lucide-react";
import type { ThemeMode } from "@/store/types";

export type BuiltinTheme = {
  id: ThemeMode;
  label: string;
  /** A few words on how it looks, for first-run setup. */
  hint: string;
  icon: LucideIcon;
  keywords: string[];
};

/** The app's own themes, in the order every picker lists them. */
export const BUILTIN_THEMES: BuiltinTheme[] = [
  { id: "system", label: "System", hint: "Match the Mac", icon: Monitor, keywords: ["appearance", "auto", "os"] },
  { id: "dark", label: "Dark", hint: "Dim and quiet", icon: Moon, keywords: ["appearance", "color", "night"] },
  {
    id: "modern-dark",
    label: "Modern Dark",
    hint: "VS Code dark",
    icon: MoonStar,
    keywords: ["appearance", "color", "dark"],
  },
  {
    id: "high-contrast",
    label: "High Contrast Dark",
    hint: "Black, white and bold",
    icon: Contrast,
    keywords: ["appearance", "color", "dark", "accessibility"],
  },
  { id: "light", label: "Light", hint: "Bright and clean", icon: Sun, keywords: ["appearance", "color", "day"] },
];
