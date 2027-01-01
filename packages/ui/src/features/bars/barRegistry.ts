import type { ComponentType } from "react";
import { BarChart3, Coffee, GitBranch, Globe, Play, SquareTerminal, Zap, type LucideIcon } from "lucide-react";
import { inMacApp } from "@/engine/link";
import { BrowserTopChrome } from "@/features/browser";
import { BranchBarItem } from "@/features/chrome/BranchBarItem";
import { SnippetsButton } from "@/features/chrome/SnippetsButton";
import { TerminalToggleButton } from "@/features/chrome/TerminalToggleButton";
import { KeepAwakeButton } from "@/features/keep-awake";
import { RunScriptButton } from "@/features/run-script";
import { LiveUsagePill } from "@/features/usage/LiveUsagePill";
import { setLiveUsageShown } from "@/features/usage/liveUsagePref";
import type { UIState } from "@/store/ui";
import type { BarArea } from "./barLayout";

/**
 * The app's own movable bar items, in their starting order. To add one, add an
 * entry: hiding, moving, dragging and the checklist come with it. The component
 * draws the button; it places its menu or tooltip with `useBarPlacement`, and
 * opens a menu with `BarMenuTrigger` (both in `@/components/bar-item`).
 */
export type AppBarItem = {
  /** Saved in config: never rename. An extension's id always holds a colon, so these must not. */
  id: string;
  title: string;
  icon: LucideIcon;
  component: ComponentType;
  /** Where it starts out. Default: the title bar's right. */
  area?: BarArea;
  /** False while it has nothing to show, so it isn't offered either. */
  available?: (s: UIState) => boolean;
  /** For one with a switch of its own in Settings: hiding it here is that same switch. */
  shown?: { read: (s: UIState) => boolean; save: (shown: boolean) => Promise<void> };
};

export const APP_BAR_ITEMS: ReadonlyArray<AppBarItem> = [
  {
    id: "live-usage",
    title: "Live usage",
    icon: BarChart3,
    component: LiveUsagePill,
    shown: { read: (s) => s.showLiveUsage, save: setLiveUsageShown },
  },
  { id: "branch", title: "Branch", icon: GitBranch, component: BranchBarItem },
  { id: "keep-awake", title: "Keep awake", icon: Coffee, component: KeepAwakeButton },
  { id: "terminal", title: "Terminal", icon: SquareTerminal, component: TerminalToggleButton },
  { id: "browser", title: "Browser", icon: Globe, component: BrowserTopChrome, available: inMacApp },
  { id: "run-script", title: "Run script", icon: Play, component: RunScriptButton },
  {
    id: "snippets",
    title: "Snippets",
    icon: Zap,
    component: SnippetsButton,
    available: (s) => s.snippets.length > 0,
  },
];

/** Hides or shows an item that keeps that in a setting of its own. False for the rest. */
export function saveOwnVisibility(id: string, shown: boolean): boolean {
  const own = APP_BAR_ITEMS.find((item) => item.id === id)?.shown;
  if (own) void own.save(shown);
  return !!own;
}
