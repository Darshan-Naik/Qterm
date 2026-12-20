import { createStore, createUseStore } from "qortex-store-react";
import type { SettingsPage, UIState } from "./types";
import {
  DEFAULT_SCOPE,
  FONT_SIZE_DEFAULT,
  DEFAULT_IDE,
  SIDEBAR_DEFAULT,
  SIDEBAR_FOOTER_DEFAULT,
  SIDEBAR_GROUP_BY_DEFAULT,
  UI_ZOOM_DEFAULT,
  NOTIFY_COMMAND_MIN_DEFAULT,
  COMPOSER_GLOW_DEFAULT,
  SHOW_LIVE_USAGE_DEFAULT,
  PROJECT_RAIL_DEFAULT,
  SIDEBAR_LAYOUT_DEFAULT,
} from "./defaults";

export {
  DEFAULT_SCOPE,
  FONT_SIZE_DEFAULT,
  FONT_SIZE_MAX,
  FONT_SIZE_MIN,
  DEFAULT_IDE,
  SIDEBAR_DEFAULT,
  SIDEBAR_FOOTER_DEFAULT,
  SIDEBAR_FOOTER_IDS,
  SIDEBAR_GROUP_BY_DEFAULT,
  SIDEBAR_GROUP_BY_OPTIONS,
  SIDEBAR_MAX,
  SIDEBAR_MIN,
  UI_ZOOM_DEFAULT,
  UI_ZOOM_MAX,
  UI_ZOOM_MIN,
  UI_ZOOM_STEP,
  NOTIFY_COMMAND_MIN_DEFAULT,
  NOTIFY_COMMAND_MIN_MIN,
  COMPOSER_GLOW_DEFAULT,
  SHOW_LIVE_USAGE_DEFAULT,
  NOTIFY_COMMAND_MIN_MAX,
  clampFontSize,
  clampSidebarWidth,
  clampUiZoom,
  clampNotifyCommandMinSec,
  sanitizeSidebarFooter,
  PROJECT_RAIL_DEFAULT,
  PROJECT_RAIL_EXPAND_AT,
  PROJECT_RAIL_MAX,
  PROJECT_RAIL_MIN,
  SIDEBAR_GROUP_BY,
  SIDEBAR_LAYOUTS,
  SIDEBAR_LAYOUT_DEFAULT,
  clampProjectRailWidth,
  sanitizeSidebarGroupBy,
  sanitizeSidebarLayout,
} from "./defaults";

const TERMINAL_DRAWER_HEIGHT_KEY = "qterm.terminalDrawerHeight";
const TERMINAL_DRAWER_DEFAULT_HEIGHT = 280;

function loadTerminalDrawerHeight(): number {
  try {
    const raw = window.localStorage.getItem(TERMINAL_DRAWER_HEIGHT_KEY);
    const n = Number(raw);
    if (Number.isFinite(n) && n >= 140 && n <= 720) return Math.round(n);
  } catch {
    // ignore storage errors
  }
  return TERMINAL_DRAWER_DEFAULT_HEIGHT;
}

export const uiStore = createStore<UIState>({
  uiReady: false,
  sidebarOpen: true,
  sidebarWidth: SIDEBAR_DEFAULT,
  activeScope: DEFAULT_SCOPE,
  focusedPaneId: null,
  focusedSessionId: null,
  theme: "dark",
  fontSize: FONT_SIZE_DEFAULT,
  defaultIDE: DEFAULT_IDE,
  uiZoom: UI_ZOOM_DEFAULT,
  shell: "",
  paletteOpen: false,
  quickOpen: false,
  projectPickerOpen: false,
  projectPickerInitialQuery: "",
  terminalFindOpen: false,
  terminalFindFocusToken: 0,
  terminalDrawerOpen: false,
  terminalDrawerHeight: loadTerminalDrawerHeight(),
  terminalDrawerActiveId: null,
  terminalDrawerSplitId: null,
  terminalDrawerTabsByScope: {},
  agentSessionsOpen: false,
  snippetsOpen: false,
  aboutOpen: false,
  appMode: "workspace",
  settingsPage: "appearance",
  splitTree: null,
  previewSessionId: null,
  sessions: [],
  archivedSessions: [],
  handoffSourceId: null,
  projects: [],
  projectGroups: [],
  paneAnimations: {},
  sessionAgents: {},
  workspaceTabProjects: {},
  sessionNotices: {},
  sessionNoticeAt: {},
  sessionActivityAt: {},
  pendingIntent: null,
  suggestText: null,
  collapsedProjects: {},
  keybindings: {},
  snippets: [],
  notifyAgent: true,
  notifyCommand: true,
  notifyCommandMinSec: NOTIFY_COMMAND_MIN_DEFAULT,
  confirmQuitWhileWorking: true,
  menuBarIcon: true,
  globalHotkey: null,
  quickEntryHotkey: null,
  quickEntryHotkeyDisabled: false,
  zenMode: false,
  composerGlow: COMPOSER_GLOW_DEFAULT,
  showLiveUsage: SHOW_LIVE_USAGE_DEFAULT,
  usageModalOpen: false,
  sidebarFooter: [...SIDEBAR_FOOTER_DEFAULT],
  sidebarGroupBy: SIDEBAR_GROUP_BY_DEFAULT,
  sidebarLayout: SIDEBAR_LAYOUT_DEFAULT,
  projectRailWidth: PROJECT_RAIL_DEFAULT,
  sidebarView: "sessions",
  gitPanel: null,
  filesPanel: null,
  browserPanel: null,
  editorOverlay: null,
  openFileTabs: [],
  undockedPanels: {},
  selectedSessionIds: [],
  appUpdate: null,
});

export const useUI = createUseStore(uiStore);

export function openSettings(page: SettingsPage = "appearance") {
  if (uiStore.get().appMode === "setup") return;
  uiStore.set({
    appMode: "settings",
    settingsPage: page,
    paletteOpen: false,
    quickOpen: false,
    projectPickerOpen: false,
    terminalFindOpen: false,
  terminalFindFocusToken: 0,
  terminalDrawerOpen: false,
  terminalDrawerHeight: loadTerminalDrawerHeight(),
  terminalDrawerActiveId: null,
  terminalDrawerSplitId: null,
  terminalDrawerTabsByScope: {},
    agentSessionsOpen: false,
    snippetsOpen: false,
    gitPanel: null,
    filesPanel: null,
    browserPanel: null,
    editorOverlay: null,
  });
}

export function openProjectPicker(initialQuery = "") {
  uiStore.set({
    projectPickerOpen: true,
    projectPickerInitialQuery: initialQuery,
    paletteOpen: false,
    quickOpen: false,
    agentSessionsOpen: false,
    snippetsOpen: false,
    terminalFindOpen: false,
  terminalFindFocusToken: 0,
  terminalDrawerOpen: false,
  terminalDrawerHeight: loadTerminalDrawerHeight(),
  terminalDrawerActiveId: null,
  terminalDrawerSplitId: null,
  terminalDrawerTabsByScope: {},
  });
}

export function closeSettings() {
  if (uiStore.get().appMode === "setup") return;
  uiStore.set({ appMode: "workspace" });
}

export function openAbout() {
  uiStore.set({ aboutOpen: true });
}

export function closeAbout() {
  uiStore.set({ aboutOpen: false });
}
