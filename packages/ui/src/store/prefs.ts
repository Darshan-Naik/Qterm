import { chordsEqual } from "@/lib/shortcuts/chords";
import { DEFAULT_BINDINGS } from "@/lib/shortcuts/defaults";
import type { KeyChord, KeybindingOverrides, ShortcutId } from "@/lib/shortcuts/types";
import { isNarrow } from "@/lib/narrow";
import { createLatestSettingWriter } from "@/lib/settingsLive";
import { sanitizeBarLayout, type BarLayout } from "@/features/bars/barLayout";
import {
  GetConfig,
  SaveBarLayout,
  SaveBotBubbles,
  SaveComposerGlow,
  SaveConfirmQuitWhileWorking,
  SaveKeybindings,
  SaveMenuBarIcon,
  SaveNotifyPrefs,
  SaveResumeAfterLimit,
  SaveUIPrefs,
} from "../../wailsjs/go/main/App";
import {
  clampFontSize,
  COMPOSER_GLOW_DEFAULT,
  SHOW_LIVE_USAGE_DEFAULT,
  clampSidebarWidth,
  clampUiZoom,
  clampNotifyCommandMinSec,
  sanitizeSidebarFooter,
  clampProjectRailWidth,
  sanitizeSidebarGroupBy,
  sanitizeSidebarLayout,
  SIDEBAR_DEFAULT,
  SIDEBAR_FOOTER_IDS,
  UI_ZOOM_DEFAULT,
  UI_ZOOM_STEP,
  uiStore,
} from "./store";
import type { SidebarFooterId, SidebarGroupBy, SidebarLayout } from "./types";

/** What config.json holds of the settings, as far as the store shows them. */
type SettingsConfig = {
  fontSize?: number;
  shell?: string;
  uiZoom?: number;
  sidebarGroupBy?: string;
  sidebarLayout?: string;
  keybindings?: unknown;
  notifyAgent?: boolean | null;
  notifyCommand?: boolean | null;
  notifyCommandMinSec?: number;
  confirmQuitWhileWorking?: boolean | null;
  resumeAfterLimit?: boolean;
  menuBarIcon?: boolean | null;
  botBubbles?: boolean | null;
  composerGlow?: boolean | null;
  showLiveUsage?: boolean | null;
};

/** Validate + drop unknown ids / default-equal overrides (for config.json). */
export function sanitizeKeybindings(raw: unknown): KeybindingOverrides {
  if (!raw || typeof raw !== "object") return {};
  const out: KeybindingOverrides = {};
  for (const [id, chords] of Object.entries(raw as Record<string, unknown>)) {
    if (!(id in DEFAULT_BINDINGS)) continue;
    if (!Array.isArray(chords) || chords.length === 0) continue;
    const cleaned = chords.filter(
      (c): c is KeyChord =>
        Boolean(c) &&
        typeof c === "object" &&
        typeof (c as KeyChord).key === "string" &&
        (c as KeyChord).key.length > 0
    );
    if (!cleaned.length) continue;
    const def = DEFAULT_BINDINGS[id as ShortcutId];
    if (chordsEqual(cleaned, def)) continue;
    out[id as ShortcutId] = cleaned;
  }
  return out;
}

const writeKeybindings = createLatestSettingWriter<KeybindingOverrides>((overrides) => SaveKeybindings(overrides));

async function persistKeybindings(overrides: KeybindingOverrides) {
  await writeKeybindings(overrides);
}

/** The zoom things are drawn at. It is set for the screen at the desk, so a phone goes without. */
export const shownZoom = (zoom: number) => (isNarrow() ? UI_ZOOM_DEFAULT : zoom);

/** Draws the app at this zoom. Returns the one to keep. */
export function applyUiZoom(zoom: number) {
  const kept = clampUiZoom(zoom);
  const next = shownZoom(kept);
  const ratio = next / UI_ZOOM_DEFAULT;
  const html = document.documentElement;
  const nextZoomStyle = next === UI_ZOOM_DEFAULT ? "" : `${next}%`;
  // Never zoom <html>/<body> — CSS zoom on an ancestor breaks Radix/Floating UI
  // (position:fixed + transform). Zoom #root instead; portals stay on body.
  const app = document.getElementById("root");
  const changed =
    html.style.getPropertyValue("--ui-zoom") !== String(ratio) ||
    (app ? app.style.zoom !== nextZoomStyle : false);
  html.style.setProperty("--ui-zoom", String(ratio));
  html.style.removeProperty("zoom");
  if (app) {
    if (next === UI_ZOOM_DEFAULT) app.style.removeProperty("zoom");
    else app.style.zoom = nextZoomStyle;
  }
  if (changed) {
    // Help xterm FitAddon / layout listeners pick up the new size.
    requestAnimationFrame(() => {
      window.dispatchEvent(new Event("resize"));
    });
  }
  return kept;
}

const writeUIPrefs = createLatestSettingWriter<void>(async () => {
  const s = uiStore.get();
  // How the window at the desk is laid out isn't a phone's to change.
  const layout = isNarrow() ? await GetConfig() : s;
  await SaveUIPrefs({
    sidebarOpen: layout.sidebarOpen !== false,
    sidebarWidth: clampSidebarWidth(layout.sidebarWidth ?? SIDEBAR_DEFAULT),
    uiZoom: clampUiZoom(s.uiZoom),
    collapsedProjects: s.collapsedProjects,
    sidebarFooter: s.sidebarFooter,
    zenMode: !!layout.zenMode,
    sidebarGroupBy: s.sidebarGroupBy,
    sidebarLayout: s.sidebarLayout,
    projectRailWidth: clampProjectRailWidth(layout.projectRailWidth ?? 0),
  });
});

/** Persist sidebar / zoom / collapsed projects to config.json. */
export async function persistUIPrefs() {
  await writeUIPrefs(undefined);
}

export async function setUiZoom(zoom: number) {
  const next = applyUiZoom(zoom);
  if (next === uiStore.get().uiZoom) {
    await persistUIPrefs();
    return next;
  }
  uiStore.set({ uiZoom: next });
  await persistUIPrefs();
  return next;
}

export async function adjustUiZoom(deltaSteps: number) {
  return setUiZoom(uiStore.get().uiZoom + deltaSteps * UI_ZOOM_STEP);
}

/** Apply chrome prefs already loaded from GetConfig(). */
export function applyConfigChrome(cfg: {
  sidebarOpen?: boolean | null;
  sidebarWidth?: number;
  uiZoom?: number;
  collapsedProjects?: Record<string, boolean | undefined> | null;
  sidebarFooter?: string[] | null;
  zenMode?: boolean;
  sidebarGroupBy?: string;
  sidebarLayout?: string;
  projectRailWidth?: number;
  barLayout?: unknown;
}) {
  const zoom = clampUiZoom(typeof cfg.uiZoom === "number" ? cfg.uiZoom : UI_ZOOM_DEFAULT);
  applyUiZoom(zoom);
  const collapsed: Record<string, boolean> = {};
  if (cfg.collapsedProjects && typeof cfg.collapsedProjects === "object") {
    for (const [id, on] of Object.entries(cfg.collapsedProjects)) {
      if (typeof on === "boolean") collapsed[id] = on;
    }
  }
  uiStore.set({
    // On a phone it is put away by the room, never closed.
    sidebarOpen: isNarrow() || cfg.sidebarOpen !== false,
    sidebarWidth: clampSidebarWidth(cfg.sidebarWidth ?? SIDEBAR_DEFAULT),
    uiZoom: zoom,
    collapsedProjects: collapsed,
    sidebarFooter: sanitizeSidebarFooter(cfg.sidebarFooter),
    zenMode: !!cfg.zenMode,
    sidebarGroupBy: sanitizeSidebarGroupBy(cfg.sidebarGroupBy),
    sidebarLayout: sanitizeSidebarLayout(cfg.sidebarLayout),
    projectRailWidth: clampProjectRailWidth(cfg.projectRailWidth ?? 0),
    barLayout: sanitizeBarLayout(cfg.barLayout),
  });
}

/** The settings among them, as the store keeps them. */
export function settingsFrom(cfg: SettingsConfig) {
  return {
    fontSize: clampFontSize(cfg.fontSize ?? 0),
    shell: cfg.shell || "",
    keybindings: sanitizeKeybindings(cfg.keybindings),
    notifyAgent: cfg.notifyAgent !== false,
    notifyCommand: cfg.notifyCommand !== false,
    notifyCommandMinSec: clampNotifyCommandMinSec(cfg.notifyCommandMinSec ?? 0),
    confirmQuitWhileWorking: cfg.confirmQuitWhileWorking !== false,
    resumeAfterLimit: !!cfg.resumeAfterLimit,
    menuBarIcon: cfg.menuBarIcon !== false,
    botBubbles: cfg.botBubbles !== false,
    composerGlow: cfg.composerGlow ?? COMPOSER_GLOW_DEFAULT,
    showLiveUsage: cfg.showLiveUsage ?? SHOW_LIVE_USAGE_DEFAULT,
  };
}

/** Settings changed outside this window's own Settings page: an agent, say. */
export function applySavedSettings(cfg: SettingsConfig) {
  uiStore.set({
    ...settingsFrom(cfg),
    uiZoom: applyUiZoom(cfg.uiZoom ?? UI_ZOOM_DEFAULT),
    sidebarGroupBy: sanitizeSidebarGroupBy(cfg.sidebarGroupBy),
    sidebarLayout: sanitizeSidebarLayout(cfg.sidebarLayout),
  });
}

/** Null puts every bar item back where it starts out. */
export async function saveBarLayout(layout: BarLayout | null) {
  const next = sanitizeBarLayout(layout);
  uiStore.set({ barLayout: next });
  await SaveBarLayout(next);
}

export function setSidebarGroupBy(groupBy: SidebarGroupBy) {
  if (uiStore.get().sidebarGroupBy === groupBy) return;
  uiStore.set({ sidebarGroupBy: groupBy });
  void persistUIPrefs();
}

export function setSidebarLayout(layout: SidebarLayout) {
  if (uiStore.get().sidebarLayout === layout) return;
  uiStore.set({ sidebarLayout: layout });
  void persistUIPrefs();
}

/** Live resize updates the store only; `persist` writes it once the drag ends. */
export function setProjectRailWidth(width: number, persist = false) {
  const next = clampProjectRailWidth(width);
  if (uiStore.get().projectRailWidth !== next) uiStore.set({ projectRailWidth: next });
  if (persist) void persistUIPrefs();
}

export function setZenMode(zen: boolean) {
  if (uiStore.get().zenMode === zen) return;
  uiStore.set({ zenMode: zen });
  void persistUIPrefs();
}

export function toggleZenMode() {
  setZenMode(!uiStore.get().zenMode);
}

export function setSidebarFooterItem(id: SidebarFooterId, on: boolean) {
  const enabled = new Set(uiStore.get().sidebarFooter);
  if (on) enabled.add(id);
  else enabled.delete(id);
  uiStore.set({
    sidebarFooter: SIDEBAR_FOOTER_IDS.filter((item) => enabled.has(item)),
  });
  void persistUIPrefs();
}

export function toggleProjectCollapsed(projectId: string) {
  const cur = uiStore.get().collapsedProjects;
  uiStore.set({
    collapsedProjects: { ...cur, [projectId]: !cur[projectId] },
  });
  void persistUIPrefs();
}

export async function setKeybinding(id: ShortcutId, chords: KeyChord[]) {
  const cur = { ...uiStore.get().keybindings };
  if (!chords.length || chordsEqual(chords, DEFAULT_BINDINGS[id])) {
    delete cur[id];
  } else {
    cur[id] = chords;
  }
  uiStore.set({ keybindings: cur });
  await persistKeybindings(cur);
}

export async function resetKeybinding(id: ShortcutId) {
  const cur = { ...uiStore.get().keybindings };
  if (!(id in cur)) return;
  delete cur[id];
  uiStore.set({ keybindings: cur });
  await persistKeybindings(cur);
}

export async function resetAllKeybindings() {
  if (!Object.keys(uiStore.get().keybindings).length) return;
  uiStore.set({ keybindings: {} });
  await persistKeybindings({});
}

const writeNotifyPrefs = createLatestSettingWriter<{ agent: boolean; command: boolean; minSec: number }>(
  ({ agent, command, minSec }) => SaveNotifyPrefs(agent, command, minSec),
);

export async function saveNotifyPrefs(agent: boolean, command: boolean, minSec: number) {
  const next = clampNotifyCommandMinSec(minSec);
  uiStore.set({
    notifyAgent: agent,
    notifyCommand: command,
    notifyCommandMinSec: next,
  });
  await writeNotifyPrefs({ agent, command, minSec: next });
}

type SwitchPref = "composerGlow" | "menuBarIcon" | "confirmQuitWhileWorking" | "resumeAfterLimit" | "botBubbles";

/** Saves an on/off choice that shows at once, and goes back if it can't be saved. */
const switchPref = (key: SwitchPref, save: (on: boolean) => Promise<unknown>) => {
  const write = createLatestSettingWriter<boolean>(save);
  return async (on: boolean) => {
    uiStore.set({ [key]: on });
    try {
      await write(on);
    } catch (e) {
      if (uiStore.get()[key] === on) uiStore.set({ [key]: !on });
      throw e;
    }
  };
};

export const saveComposerGlow = switchPref("composerGlow", SaveComposerGlow);
export const saveMenuBarIcon = switchPref("menuBarIcon", SaveMenuBarIcon);
export const saveConfirmQuitWhileWorking = switchPref("confirmQuitWhileWorking", SaveConfirmQuitWhileWorking);
export const saveResumeAfterLimit = switchPref("resumeAfterLimit", SaveResumeAfterLimit);
export const saveBotBubbles = switchPref("botBubbles", SaveBotBubbles);
