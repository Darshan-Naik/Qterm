import { toast } from "sonner";
import {
  createDefaultAgentChat,
  createDefaultTerminal,
  createTerminal,
  currentScope,
  DEFAULT_SCOPE,
  focusSession,
  isUnbound,
  promotePreviewSession,
} from "@/lib/sessions";
import { toggleProjectTerminal } from "@/lib/terminalPanel";
import { toggleGitToolkit } from "@/features/git";
import {
  addProjectFolder,
  archiveFocusedSession,
  deleteFocusedTerminal,
  newSessionInActiveProject,
  removeActiveProject,
  renameActiveProject,
  renameFocusedTerminal,
  revealActiveProject,
} from "@/lib/menuActions";
import { goToProject } from "@/lib/goToProject";
import { IS_MAC } from "@/lib/platform";
import { navigateBack as goNavBack, navigateForward as goNavForward } from "@/lib/navHistory";
import { matchShortcut, metaFor, type ShortcutId } from "@/lib/shortcuts";
import { dispatchNewOrchestrator } from "@/lib/workspaceEvents";
import { insertSnippet, matchSnippetChord } from "@/lib/snippets";
import { isKeybindingCapturing } from "@/lib/shortcuts/capture";
import { handleExtensionShortcut, isExtensionShortcut } from "@/features/extensions/extensionShortcuts";
import {
  adjustUiZoom,
  closeSettings,
  openProjectPicker,
  openSettings,
  persistUIPrefs,
  setUiZoom,
  toggleZenMode,
  UI_ZOOM_DEFAULT,
  uiStore,
} from "@/store/ui";
import { closeFocused, cycleFocus, cycleTerminal, splitFocused } from "@/app/splitActions";
import { fileTabId, promoteFileTab } from "@/features/files/open";
import { closeEditorOverlayGuarded } from "@/features/files/unsaved";
import { openNewChat } from "@/features/new-chat/newChatTab";
import { errorMessage } from "@/lib/errorMessage";
import { listedSessions } from "@/lib/listedSession";
import { isWorkspaceTab } from "@/lib/workspaceTabs";
import { applyThemeChoice } from "@/features/themes";
import { OPEN_RUN_SCRIPT_EVENT } from "@/features/run-script";
import { routeAppFind } from "@/features/sidebar/appFind";
import { projectsInOrder, sessionsInOrder } from "@/features/sidebar/projectBuckets";
import { focusSidebarSearch } from "@/features/sidebar/sidebarSearchFocus";

async function cycleProject(dir: number) {
  const { projects, projectGroups, activeScope } = uiStore.get();
  const ordered = projectsInOrder(projects, projectGroups);
  if (ordered.length === 0) return;
  const at = ordered.findIndex((p) => p.id === activeScope);
  const next = at < 0 ? (dir > 0 ? 0 : -1) : at + dir;
  await goToProject(ordered[(next + ordered.length) % ordered.length].id);
}

/** An open dialog, menu or popover, or the editor's own widgets, close on Escape before what is behind them does. */
function escapeIsTaken(e: KeyboardEvent): boolean {
  if (document.querySelector('[role="dialog"][data-state="open"], [role="menu"][data-state="open"]')) return true;
  const target = e.target as HTMLElement | null;
  return Boolean(
    target?.closest(".find-widget, .suggest-widget, .monaco-inputbox, [role='menu'], [data-keep-escape]")
  );
}

function isTerminalClearCmdK(e: KeyboardEvent, id: ShortcutId): boolean {
  return (
    id === "commandPalette" &&
    e.metaKey &&
    !e.ctrlKey &&
    !e.shiftKey &&
    !e.altKey &&
    e.key.toLowerCase() === "k" &&
    Boolean((e.target as HTMLElement | null)?.closest(".xterm"))
  );
}

const HANDLERS: Record<ShortcutId, () => void | Promise<void>> = {
  commandPalette: () => {
    uiStore.set({
      paletteOpen: true,
      quickOpen: false,
      agentSessionsOpen: false,
      snippetsOpen: false,
      terminalFindOpen: false,
    });
  },
  quickOpen: () => {
    uiStore.set({
      quickOpen: true,
      paletteOpen: false,
      projectPickerOpen: false,
      agentSessionsOpen: false,
      snippetsOpen: false,
      terminalFindOpen: false,
    });
  },
  projectPicker: () => openProjectPicker(""),
  sessionPicker: () => openProjectPicker("#"),
  openShortcuts: () => {
    const st = uiStore.get();
    if (st.appMode === "settings" && st.settingsPage === "shortcuts") {
      closeSettings();
    } else {
      openSettings("shortcuts");
    }
  },
  toggleTerminal: () => {
    void toggleProjectTerminal().catch((e) =>
      toast.error(String((e as { message?: string })?.message || e || "Could not toggle terminal panel"))
    );
  },
  agentSessions: () => {
    uiStore.set({
      agentSessionsOpen: true,
      paletteOpen: false,
      quickOpen: false,
      snippetsOpen: false,
      terminalFindOpen: false,
    });
  },
  findInTerminal: () => routeAppFind(),
  sidebarSearch: () => void focusSidebarSearch(),
  openSettings: () => openSettings(),
  toggleTheme: () => {
    const current = uiStore.get().theme;
    const next = current === "dark" || current === "modern-dark" ? "light" : "dark";
    applyThemeChoice(next);
  },
  zoomIn: () => void adjustUiZoom(1),
  zoomOut: () => void adjustUiZoom(-1),
  zoomReset: () => void setUiZoom(UI_ZOOM_DEFAULT),
  toggleSidebar: () => {
    uiStore.set({ sidebarOpen: !uiStore.get().sidebarOpen });
    void persistUIPrefs();
  },
  toggleToolsSidebar: () => {
    void import("@/features/sidebar/toolsToggle").then((m) => m.toggleToolsSidebar());
  },
  newTerminal: () => void createDefaultAgentChat(),
  newChat: () => openNewChat(),
  newOrchestrator: () => {
    const scope = currentScope();
    dispatchNewOrchestrator(scope === DEFAULT_SCOPE ? "" : scope);
  },
  newProject: () => void addProjectFolder(),
  cyclePaneNext: () => cycleFocus(1),
  cyclePanePrev: () => cycleFocus(-1),
  cycleTerminalNext: () => void cycleTerminal(1),
  cycleTerminalPrev: () => void cycleTerminal(-1),
  splitRight: () => void splitFocused("horizontal"),
  splitDown: () => void splitFocused("vertical"),
  closePane: () => void closeFocused(),
  keepTabOpen: () => {
    const { editorOverlay, focusedSessionId } = uiStore.get();
    if (editorOverlay?.kind === "file") {
      promoteFileTab(fileTabId(editorOverlay));
      return;
    }
    if (focusedSessionId) promotePreviewSession(focusedSessionId);
  },
  newPlainTerminal: () => {
    const scope = currentScope();
    if (scope === DEFAULT_SCOPE) void createDefaultTerminal();
    else void createTerminal(scope);
  },
  nextProject: () => void cycleProject(1),
  prevProject: () => void cycleProject(-1),
  renameTerminal: () => renameFocusedTerminal(),
  archiveSession: () => void archiveFocusedSession(),
  deleteTerminal: () => void deleteFocusedTerminal(),
  newTerminalInProject: () => void newSessionInActiveProject(),
  renameProject: () => void renameActiveProject(),
  revealProject: () => void revealActiveProject(),
  removeProject: () => void removeActiveProject(),
  gitToolkit: () => toggleGitToolkit(),
  snippetPalette: () => {
    uiStore.set({
      snippetsOpen: true,
      paletteOpen: false,
      quickOpen: false,
      agentSessionsOpen: false,
      terminalFindOpen: false,
    });
  },
  copyLastOutput: () => {
    const id = uiStore.get().focusedSessionId;
    if (!id) return;
    void import("../../wailsjs/go/main/App").then(({ CopyLastCommandOutput }) =>
      CopyLastCommandOutput(id).then(
        () => toast.message("Copied last command output"),
        (e) => toast.error(String(e?.message || e || "No command output yet")),
      ),
    );
  },
  prevCommand: () => {
    const id = uiStore.get().focusedSessionId;
    if (id) void import("@/features/terminal/sessionTerminals").then((m) => m.jumpSessionCommand(id, -1));
  },
  nextCommand: () => {
    const id = uiStore.get().focusedSessionId;
    if (id) void import("@/features/terminal/sessionTerminals").then((m) => m.jumpSessionCommand(id, 1));
  },
  jumpUnread: () => {
    void import("@/lib/jumpUnread").then((m) => {
      if (!m.jumpToUnread()) toast.message("No unread agent terminals");
    });
  },
  filesPanel: () => {
    void import("@/features/git").then(async ({ resolveGitTarget }) => {
      const { openFilesPanel } = await import("@/features/files");
      const target = resolveGitTarget();
      if (!target?.projectId) {
        toast.message("Select a project first");
        return;
      }
      openFilesPanel(target.projectId);
    });
  },
  sessionInspector: () => {
    if (!uiStore.get().focusedSessionId) {
      toast.message("Focus a session first");
      return;
    }
    void import("@/features/session-inspector").then(({ openSessionInspector }) => openSessionInspector());
  },
  changesReview: () => {
    void import("@/features/git").then(async ({ resolveGitTarget }) => {
      const { openChangesReview } = await import("@/features/files");
      const target = resolveGitTarget();
      if (!target?.projectId) {
        toast.message("Select a project first");
        return;
      }
      openChangesReview(target.projectId);
    });
  },
  pullRequests: () => {
    void import("@/features/git").then(async ({ openGitToolkitAt, resolveGitTarget }) => {
      const target = resolveGitTarget("main");
      if (!target) {
        toast.message("Add or select a project first");
        return;
      }
      await openGitToolkitAt({ ...target, openPullRequests: true }, uiStore.get().focusedSessionId);
    });
  },
  toggleChat: () => {
    const id = uiStore.get().focusedSessionId;
    if (!id) {
      toast.message("Focus a session first");
      return;
    }
    const session = uiStore.get().sessions.find((s) => s.id === id);
    const next = session?.view === "chat" ? "cli" : "chat";
    void import("@/features/panes/switchSessionView").then(({ switchSessionView }) =>
      switchSessionView(id, next),
    );
  },
  keepAwake: () => {
    void import("../../wailsjs/go/main/App").then(async ({ KeepAwakeActive, SetKeepAwake }) => {
      try {
        const on = !(await KeepAwakeActive());
        await SetKeepAwake(on);
        toast.message(on ? "Keeping this machine awake" : "Sleep allowed again");
      } catch (e) {
        toast.error(String((e as { message?: string })?.message || e || "Keep awake failed"));
      }
    });
  },
  scriptRunner: () => {
    window.dispatchEvent(new CustomEvent(OPEN_RUN_SCRIPT_EVENT));
  },
  browserPanel: () => {
    void import("@/features/browser").then(({ browserProjectOf, openBrowserPanel }) => {
      openBrowserPanel(browserProjectOf(uiStore.get()));
    });
  },
  newAutomation: () => {
    window.dispatchEvent(new CustomEvent("qterm:new-automation"));
  },
  toggleZenMode: () => {
    toggleZenMode();
  },
  openUsage: () => {
    uiStore.set({ usageModalOpen: true });
  },
  toggleBotBubbles: () => {
    void import("@/features/bot-overlay").then(({ ToggleBotBubbles }) =>
      ToggleBotBubbles().then(
        (on) => toast.message(on ? "Bot bubbles on" : "Bot bubbles off"),
        (e) => toast.error(errorMessage(e, "Could not toggle bot bubbles")),
      ),
    );
  },
  toggleDictation: () => {
    void import("@/features/dictation").then((m) => m.toggleDictation());
  },
  toggleSideChat: () => {
    const id = uiStore.get().focusedSessionId;
    window.dispatchEvent(
      new CustomEvent("qterm:toggle-side-chat", { detail: id ? { sessionId: id } : {} }),
    );
  },
  undockPanel: () => {
    void import("@/features/panels").then(
      async ({ undockBrowserPanel, undockEditorOverlay, undockSession }) => {
        const overlay = uiStore.get().editorOverlay;
        if (overlay?.kind === "review" || overlay?.kind === "diff") {
          await undockEditorOverlay();
          return;
        }
        if (uiStore.get().browserPanel) {
          await undockBrowserPanel();
          return;
        }
        const id = uiStore.get().focusedSessionId;
        // Orchestrator and automation tabs stay in the panes.
        if (id && !isWorkspaceTab(id)) {
          await undockSession(id);
          return;
        }
        toast.message("Open a review, diff, browser, or session first");
      },
    );
  },
  navigateBack: () => {
    goNavBack();
  },
  navigateForward: () => {
    goNavForward();
  },
};

function indexDigit(e: KeyboardEvent): number | null {
  const m = /^Digit([1-9])$/.exec(e.code);
  if (m) return Number(m[1]) - 1;
  if (/^[1-9]$/.test(e.key)) return Number(e.key) - 1;
  return null;
}

/** ⌘1 to ⌘9, with ⌥ for sessions rather than projects. */
function isIndexShortcutEvent(e: KeyboardEvent): boolean {
  const mod = IS_MAC ? e.metaKey && !e.ctrlKey : e.ctrlKey;
  return mod && !e.shiftKey && indexDigit(e) !== null;
}

function handleIndexShortcut(e: KeyboardEvent): boolean {
  const idx = isIndexShortcutEvent(e) ? indexDigit(e) : null;
  if (idx === null) return false;
  const state = uiStore.get();
  if (e.altKey) {
    const focused = state.sessions.find((s) => s.id === state.focusedSessionId);
    const scope = focused ? focused.projectId : state.activeScope;
    const project = isUnbound(scope) ? undefined : state.projects.find((p) => p.id === scope);
    const own = listedSessions(state.sessions).filter((s) =>
      project ? s.projectId === project.id : isUnbound(s.projectId)
    );
    const target = sessionsInOrder(own, project?.path ?? "")[idx];
    if (!target) return false;
    void focusSession(target.id);
  } else {
    const project = projectsInOrder(state.projects, state.projectGroups)[idx];
    if (!project) return false;
    void goToProject(project.id);
  }
  e.preventDefault();
  e.stopPropagation();
  return true;
}

// Per-event memoization so capture-phase handleAppShortcut and xterm's
// attachCustomKeyEventHandler never scan all shortcuts twice for one keydown.
const shortcutDecisionCache = new WeakMap<KeyboardEvent, boolean>();

function hasModifier(e: KeyboardEvent): boolean {
  return e.metaKey || e.ctrlKey || e.altKey;
}

/**
 * Handle an app shortcut. Returns true if the event was consumed.
 * Safe to call from capture-phase window listeners and xterm custom key handlers.
 */
export function handleAppShortcut(e: KeyboardEvent): boolean {
  if (e.isComposing) return false;
  // Settings rebinding UI owns the event.
  if (isKeybindingCapturing()) return false;
  const state = uiStore.get();
  // First-run setup owns the keyboard until it finishes.
  if (state.appMode === "setup") return false;

  const settings = state.appMode === "settings";

  if (e.key === "Escape") {
    if (state.terminalFindOpen) {
      e.preventDefault();
      e.stopPropagation();
      uiStore.set({ terminalFindOpen: false });
      const id = state.focusedSessionId;
      if (id) {
        void import("@/features/terminal/sessionTerminals").then((m) => {
          m.clearSessionFind(id);
          m.focusTerminal(id);
        });
      }
      shortcutDecisionCache.set(e, true);
      return true;
    }
    if (settings) {
      if (escapeIsTaken(e)) {
        shortcutDecisionCache.set(e, false);
        return false;
      }
      e.preventDefault();
      e.stopPropagation();
      closeSettings();
      shortcutDecisionCache.set(e, true);
      return true;
    }
    if (state.editorOverlay) {
      if (escapeIsTaken(e)) {
        shortcutDecisionCache.set(e, false);
        return false;
      }
      e.preventDefault();
      e.stopPropagation();
      void closeEditorOverlayGuarded();
      shortcutDecisionCache.set(e, true);
      return true;
    }
    shortcutDecisionCache.set(e, false);
    return false;
  }

  // Fast path: plain typing without modifiers skips index/extension/snippet scans.
  const mod = hasModifier(e);
  const id = matchShortcut(e, state.keybindings);
  if (id) {
    if (settings && metaFor(id).whenSettings === "block") {
      shortcutDecisionCache.set(e, false);
      return false;
    }
    // Let Monaco handle ⌘/ (toggle line comment) while the code editor is focused.
    if (id === "openShortcuts" && (e.target as HTMLElement | null)?.closest(".monaco-editor")) {
      shortcutDecisionCache.set(e, false);
      return false;
    }
    // Let ⌘K clear the terminal when xterm has focus; ⌘⇧P still opens Command Palette everywhere.
    if (isTerminalClearCmdK(e, id)) {
      shortcutDecisionCache.set(e, false);
      return false;
    }

    e.preventDefault();
    e.stopPropagation();
    void HANDLERS[id]();
    shortcutDecisionCache.set(e, true);
    return true;
  }

  if (settings || !mod) {
    shortcutDecisionCache.set(e, false);
    return false;
  }
  if (handleIndexShortcut(e)) {
    shortcutDecisionCache.set(e, true);
    return true;
  }
  if (handleExtensionShortcut(e)) {
    shortcutDecisionCache.set(e, true);
    return true;
  }
  const snippet = matchSnippetChord(e, state.snippets);
  if (!snippet) {
    shortcutDecisionCache.set(e, false);
    return false;
  }
  e.preventDefault();
  e.stopPropagation();
  void insertSnippet(snippet);
  shortcutDecisionCache.set(e, true);
  return true;
}

/** True when this key should be owned by the app (not the PTY / xterm). */
export function isAppShortcut(e: KeyboardEvent): boolean {
  const cached = shortcutDecisionCache.get(e);
  if (cached !== undefined) return cached;
  if (e.isComposing) return false;
  if (isKeybindingCapturing()) return true;
  const state = uiStore.get();
  if (state.appMode === "setup") return false;
  if (
    e.key === "Escape" &&
    (state.appMode === "settings" ||
      state.terminalFindOpen ||
      !!state.editorOverlay)
  ) {
    shortcutDecisionCache.set(e, true);
    return true;
  }
  const mod = hasModifier(e);
  const matched = matchShortcut(e, state.keybindings);
  if (matched && isTerminalClearCmdK(e, matched)) {
    shortcutDecisionCache.set(e, false);
    return false;
  }
  const owned =
    matched !== null ||
    (mod &&
      (isIndexShortcutEvent(e) ||
        (state.appMode !== "settings" && isExtensionShortcut(e)) ||
        matchSnippetChord(e, state.snippets) !== null));
  shortcutDecisionCache.set(e, owned);
  return owned;
}
