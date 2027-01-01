import type { SidebarFooterId } from "./types";

/**
 * App-level UI defaults. Keep numeric values in sync with `internal/config`
 * (DefaultFontSize, DefaultSidebarWidth, DefaultUiZoom, DefaultScope, …).
 */
export const DEFAULT_SCOPE = "_default";

export const SIDEBAR_MIN = 180;
export const SIDEBAR_MAX = 480;
export const SIDEBAR_DEFAULT = 240;

/** Catalog order: left cluster then right cluster. */
export const SIDEBAR_FOOTER_IDS: SidebarFooterId[] = ["palette", "agent", "theme", "settings"];

/** Current footer: agent (if a CLI is connected) + settings. */
export const SIDEBAR_FOOTER_DEFAULT: SidebarFooterId[] = ["agent", "settings"];

/** How the sidebar lists sessions. Matches config.DefaultSidebarGroupBy. */
export type SidebarGroupBy = "project" | "status" | "recent";
export const SIDEBAR_GROUP_BY: SidebarGroupBy[] = ["project", "status", "recent"];
/** Menu order for the Group by choices. */
export const SIDEBAR_GROUP_BY_OPTIONS = SIDEBAR_GROUP_BY;
export const SIDEBAR_GROUP_BY_DEFAULT: SidebarGroupBy = "project";

/** Every project in one tree, or a project rail beside one project's sessions. */
export type SidebarLayout = "grouped" | "project";
export const SIDEBAR_LAYOUTS: SidebarLayout[] = ["grouped", "project"];
export const SIDEBAR_LAYOUT_DEFAULT: SidebarLayout = "grouped";

/** Project switcher rail (one-project layout). Matches config.*ProjectRailWidth. */
export const PROJECT_RAIL_MIN = 56;
export const PROJECT_RAIL_MAX = 320;
export const PROJECT_RAIL_DEFAULT = 56;
/** Past this width the rail's tiles show project names. */
export const PROJECT_RAIL_EXPAND_AT = 132;

/** Right tools panel width in px, kept per device. */
export const TOOLS_WIDTH_KEY = "qterm.toolsPanelWidth";
export const TOOLS_WIDTH_MIN = 200;
export const TOOLS_WIDTH_MAX = 560;
export const TOOLS_WIDTH_DEFAULT = 280;

export function sanitizeSidebarGroupBy(raw: unknown): SidebarGroupBy {
  return SIDEBAR_GROUP_BY.includes(raw as SidebarGroupBy)
    ? (raw as SidebarGroupBy)
    : SIDEBAR_GROUP_BY_DEFAULT;
}

export function sanitizeSidebarLayout(raw: unknown): SidebarLayout {
  return SIDEBAR_LAYOUTS.includes(raw as SidebarLayout) ? (raw as SidebarLayout) : SIDEBAR_LAYOUT_DEFAULT;
}

export function clampProjectRailWidth(width: number) {
  const n = Math.round(Number(width) || PROJECT_RAIL_DEFAULT);
  return Math.min(PROJECT_RAIL_MAX, Math.max(PROJECT_RAIL_MIN, n));
}

export const FONT_SIZE_MIN = 10;
export const FONT_SIZE_MAX = 24;
export const FONT_SIZE_DEFAULT = 12;

/** The terminal's font when no extension theme or font contribution sets one. */
export const TERMINAL_FONT_FAMILY_DEFAULT = '"JetBrains Mono", Menlo, monospace';

/** Empty = first installed external editor from the catalog. */
export const DEFAULT_IDE = "";

export const UI_ZOOM_MIN = 80;
export const UI_ZOOM_MAX = 150;
export const UI_ZOOM_DEFAULT = 100;
export const UI_ZOOM_STEP = 10;

/** How much the notch shows. Matches config.DefaultNotchMode. */
export type NotchMode = "always" | "notifications" | "off";
export const DEFAULT_NOTCH_MODE: NotchMode = "always";

/** Animation level, applied as `html[data-motion]`. */
export type MotionLevel = "full" | "reduced" | "off";
/** What can be picked: a level, or whatever the Mac's Reduce Motion says. */
export type MotionChoice = "system" | MotionLevel;
export const MOTION_CHOICES: MotionChoice[] = ["system", "full", "reduced", "off"];
/** Matches config.DefaultMotionLevel. */
export const DEFAULT_MOTION_CHOICE: MotionChoice = "system";

/** How activity is drawn: the app's orbs, simple loaders, or an extension's art. Matches config.go. */
export type ActivityStyle = "orbs" | "loaders" | `extension:${string}`;
export const DEFAULT_ACTIVITY_STYLE: ActivityStyle = "orbs";

export function clampFontSize(n: number) {
  const v = Math.round(Number(n) || FONT_SIZE_DEFAULT);
  return Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, v));
}

export function clampUiZoom(zoom: number) {
  const n = Math.round(Number(zoom) || UI_ZOOM_DEFAULT);
  const stepped = Math.round(n / UI_ZOOM_STEP) * UI_ZOOM_STEP;
  return Math.min(UI_ZOOM_MAX, Math.max(UI_ZOOM_MIN, stepped));
}

export const NOTIFY_COMMAND_MIN_DEFAULT = 8;

/** Days a worktree goes unused before it counts as left behind (`DefaultWorktreeInactiveDays` in Go). */
export const WORKTREE_INACTIVE_DAYS_DEFAULT = 30;

/** The chat box glows while the agent works (`DefaultComposerGlow` in Go). */
export const COMPOSER_GLOW_DEFAULT = true;

/** The title bar shows live provider limits (`DefaultShowLiveUsage` in Go). */
export const SHOW_LIVE_USAGE_DEFAULT = true;
export const NOTIFY_COMMAND_MIN_MIN = 3;
export const NOTIFY_COMMAND_MIN_MAX = 120;

export function clampNotifyCommandMinSec(n: number) {
  const v = Math.round(Number(n) || NOTIFY_COMMAND_MIN_DEFAULT);
  if (v <= 0) return NOTIFY_COMMAND_MIN_DEFAULT;
  return Math.min(NOTIFY_COMMAND_MIN_MAX, Math.max(NOTIFY_COMMAND_MIN_MIN, v));
}

export function clampSidebarWidth(width: number) {
  const n = Math.round(Number(width) || SIDEBAR_DEFAULT);
  return Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, n));
}

const FOOTER_IDS = new Set<string>(SIDEBAR_FOOTER_IDS);

/** Missing / invalid → defaults. Empty array is valid (hide footer). */
export function sanitizeSidebarFooter(raw: unknown): SidebarFooterId[] {
  if (!Array.isArray(raw)) return [...SIDEBAR_FOOTER_DEFAULT];
  const seen = new Set<SidebarFooterId>();
  for (const id of raw) {
    if (typeof id !== "string" || !FOOTER_IDS.has(id)) continue;
    seen.add(id as SidebarFooterId);
  }
  return SIDEBAR_FOOTER_IDS.filter((id) => seen.has(id));
}
