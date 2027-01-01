import { createStore } from "qortex-store-react";
import { readDeviceNumber, readDeviceRecord } from "@/lib/deviceStore";
import { createUseStore } from "./createUseStore";
import type { SettingsPage, SplitNode, UIState } from "./types";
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
  TOOLS_WIDTH_DEFAULT,
  TOOLS_WIDTH_KEY,
  TOOLS_WIDTH_MAX,
  TOOLS_WIDTH_MIN,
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

import { isPanelTab } from "@/lib/panelTabs";
import { toolsViewAtLaunch } from "@/features/sidebar/toolsViewMemory";
import { NO_SELECTION } from "@/lib/selectionRules";
import { SIDEBARS_AT_FIRST } from "@/lib/sidebarRoom";
import {
  isPanelTerminal,
  isTerminalDrawerPaneId,
  TERMINAL_DRAWER_DEFAULT_HEIGHT,
  TERMINAL_DRAWER_HEIGHT_KEY,
  TERMINAL_DRAWER_LAYOUTS_KEY,
  TERMINAL_DRAWER_MAX_HEIGHT,
  TERMINAL_DRAWER_MIN_HEIGHT,
} from "@/lib/terminalDrawerState";

function loadTerminalDrawerHeight(): number {
  return Math.round(
    readDeviceNumber(
      TERMINAL_DRAWER_HEIGHT_KEY,
      TERMINAL_DRAWER_DEFAULT_HEIGHT,
      TERMINAL_DRAWER_MIN_HEIGHT,
      TERMINAL_DRAWER_MAX_HEIGHT
    )
  );
}

export const uiStore = createStore<UIState>({
  uiReady: false,
  sidebarOpen: true,
  sidebarWidth: SIDEBAR_DEFAULT,
  sidebars: SIDEBARS_AT_FIRST,
  toolsWidth: readDeviceNumber(TOOLS_WIDTH_KEY, TOOLS_WIDTH_DEFAULT, TOOLS_WIDTH_MIN, TOOLS_WIDTH_MAX),
  activeScope: DEFAULT_SCOPE,
  activeCheckout: null,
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
  terminalDrawerPaneId: null,
  terminalDrawerLayouts: readDeviceRecord<SplitNode | null>(TERMINAL_DRAWER_LAYOUTS_KEY),
  agentSessionsOpen: false,
  sessionSearchOpen: false,
  chatJump: null,
  snippetsOpen: false,
  aboutOpen: false,
  appMode: "workspace",
  settingsPage: "general",
  splitTree: null,
  previewSessionId: null,
  sessions: [],
  archivedSessions: [],
  handoffSourceId: null,
  projects: [],
  projectGroups: [],
  paneAnimations: {},
  sessionStates: {},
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
  resumeAfterLimit: false,
  menuBarIcon: true,
  botBubbles: true,
  zenMode: false,
  composerGlow: COMPOSER_GLOW_DEFAULT,
  showLiveUsage: SHOW_LIVE_USAGE_DEFAULT,
  usageModalOpen: false,
  sidebarFooter: [...SIDEBAR_FOOTER_DEFAULT],
  sidebarGroupBy: SIDEBAR_GROUP_BY_DEFAULT,
  sidebarLayout: SIDEBAR_LAYOUT_DEFAULT,
  projectRailWidth: PROJECT_RAIL_DEFAULT,
  barLayout: null,
  sidebarView: toolsViewAtLaunch(),
  gitPanel: null,
  filesPanel: null,
  tabStates: {},
  lastSessionId: null,
  undockedPanels: {},
  selection: NO_SELECTION,
});

export const useUI = createUseStore(uiStore);

// Noted as it happens, however it does: a click, a key, back and forward.
uiStore.subscribe((s, prev) => {
  if (s.focusedPaneId !== prev.focusedPaneId && isTerminalDrawerPaneId(s.focusedPaneId)) {
    uiStore.set({ terminalDrawerPaneId: s.focusedPaneId });
  }
  const id = s.focusedSessionId;
  if (!id || id === prev.focusedSessionId || id === s.lastSessionId || isPanelTab(id)) return;
  // The bottom panel's shells aren't what a file or a diff was opened from.
  if (isPanelTerminal(s.sessions.find((x) => x.id === id))) return;
  uiStore.set({ lastSessionId: id });
});

/** Settings lies over the workspace: panels, tabs and open files stay as they were. */
export function openSettings(page: SettingsPage = "general") {
  if (uiStore.get().appMode === "setup") return;
  uiStore.set({
    appMode: "settings",
    settingsPage: page,
    paletteOpen: false,
    quickOpen: false,
    projectPickerOpen: false,
    terminalFindOpen: false,
    agentSessionsOpen: false,
    sessionSearchOpen: false,
    snippetsOpen: false,
  });
}

export function openProjectPicker(initialQuery = "") {
  uiStore.set({
    projectPickerOpen: true,
    projectPickerInitialQuery: initialQuery,
    paletteOpen: false,
    quickOpen: false,
    agentSessionsOpen: false,
    sessionSearchOpen: false,
    snippetsOpen: false,
    terminalFindOpen: false,
  });
}

export function toggleSessionSearch() {
  uiStore.set((s) => ({
    sessionSearchOpen: !s.sessionSearchOpen,
    projectPickerOpen: false,
    paletteOpen: false,
    quickOpen: false,
    agentSessionsOpen: false,
    snippetsOpen: false,
    terminalFindOpen: false,
  }));
}

export function closeSettings() {
  const { appMode } = uiStore.get();
  if (appMode === "setup") return;
  // A field that saves as it is left hears nothing when it is taken off the page.
  if (appMode === "settings" && document.activeElement instanceof HTMLElement) document.activeElement.blur();
  uiStore.set({ appMode: "workspace" });
}

export function openAbout() {
  uiStore.set({ aboutOpen: true });
}

export function closeAbout() {
  uiStore.set({ aboutOpen: false });
}
