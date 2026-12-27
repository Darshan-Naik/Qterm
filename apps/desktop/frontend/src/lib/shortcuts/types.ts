/** Stable ids for rebindable app shortcuts. */
export type ShortcutId =
  | "commandPalette"
  | "quickOpen"
  | "projectPicker"
  | "sessionPicker"
  | "searchSessions"
  | "openShortcuts"
  | "toggleTerminal"
  | "agentSessions"
  | "findInTerminal"
  | "openSettings"
  | "newTerminal"
  | "newChat"
  | "newOrchestrator"
  | "newProject"
  | "sidebarSearch"
  | "toggleSidebar"
  | "toggleToolsSidebar"
  | "cyclePaneNext"
  | "cyclePanePrev"
  | "cycleTerminalNext"
  | "cycleTerminalPrev"
  | "splitRight"
  | "splitDown"
  | "closePane"
  | "keepTabOpen"
  | "newPlainTerminal"
  | "nextProject"
  | "prevProject"
  | "renameTerminal"
  | "archiveSession"
  | "deleteTerminal"
  | "newTerminalInProject"
  | "renameProject"
  | "revealProject"
  | "removeProject"
  | "gitToolkit"
  | "snippetPalette"
  | "copyLastOutput"
  | "prevCommand"
  | "nextCommand"
  | "jumpUnread"
  | "toggleTheme"
  | "zoomIn"
  | "zoomOut"
  | "zoomReset"
  | "filesPanel"
  | "sessionInspector"
  | "changesReview"
  | "pullRequests"
  | "toggleChat"
  | "keepAwake"
  | "scriptRunner"
  | "browserPanel"
  | "newSchedule"
  | "toggleZenMode"
  | "openUsage"
  | "toggleBotBubbles"
  | "toggleDictation"
  | "toggleSideChat"
  | "undockPanel"
  | "navigateBack"
  | "navigateForward";

export type ShortcutGroup = "General" | "View" | "Terminal" | "Project" | "Agents";

/** A single key chord (modifiers + key). */
export type KeyChord = {
  /** Normalized key: lowercase letter, or special like "Tab", "Backspace", ",", "[", "]". */
  key: string;
  /** Optional KeyboardEvent.code alternatives (e.g. Equal + NumpadAdd). */
  codes?: string[];
  /** ⌘ (Mac) or Ctrl (Win/Linux). */
  metaOrCtrl?: boolean;
  /** Ctrl without Meta — e.g. Ctrl+Tab. */
  ctrlOnly?: boolean;
  shift?: boolean;
  alt?: boolean;
};

export type ShortcutMeta = {
  id: ShortcutId;
  label: string;
  description?: string;
  group: ShortcutGroup;
  /** When settings is open: allow (default for global) or block. */
  whenSettings: "allow" | "block";
};

/** User overrides — only customized ids are stored. */
export type KeybindingOverrides = Partial<Record<ShortcutId, KeyChord[]>>;
