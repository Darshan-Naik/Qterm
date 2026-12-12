import { toast } from "sonner";
import {
  createDefaultAgentChat,
  createDefaultTerminal,
  createTerminal,
  currentScope,
  DEFAULT_SCOPE,
  focusSession,
  isUnbound,
  setActiveScope,
} from "@/lib/sessions";
import { toggleGitToolkit } from "@/features/git";
import {
  deleteFocusedTerminal,
  newSessionInActiveProject,
  removeActiveProject,
  renameActiveProject,
  renameFocusedTerminal,
  revealActiveProject,
} from "@/lib/menuActions";
import { navigateBack as goNavBack, navigateForward as goNavForward } from "@/lib/navHistory";
import { matchShortcut, metaFor, type ShortcutId } from "@/lib/shortcuts";
import { insertSnippet, matchSnippetChord } from "@/lib/snippets";
import { isKeybindingCapturing } from "@/lib/shortcuts/capture";
import {
  adjustUiZoom,
  closeSettings,
  openProjectPicker,
  openSettings,
  persistUIPrefs,
  setThemeMode,
  setUiZoom,
  toggleZenMode,
  UI_ZOOM_DEFAULT,
  uiStore,
} from "@/store/ui";
import { closeFocused, cycleFocus, cycleTerminal, splitFocused } from "@/app/splitActions";
import { closeEditorOverlayGuarded } from "@/features/files/unsaved";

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
    const st = uiStore.get();
    const focused = st.sessions.find((s) => s.id === st.focusedSessionId);
    const scope =
      focused && !isUnbound(focused.projectId)
        ? focused.projectId
        : !isUnbound(st.activeScope)
          ? st.activeScope
          : "";
    const scopedSessions = st.sessions.filter((s) => (scope ? s.projectId === scope : isUnbound(s.projectId)));
    const plainTerminals = scopedSessions.filter((s) => (s.kind || "terminal") !== "agent" || s.view === "cli");
    if (focused && (focused.kind || "terminal") !== "agent") {
      // Currently on a plain shell terminal: jump back to the latest agent session in this scope if any.
      const agent = scopedSessions.find((s) => s.id !== focused.id && s.kind === "agent");
      if (agent) {
        void focusSession(agent.id);
        return;
      }
    }
    const existing = plainTerminals.find((s) => s.id !== st.focusedSessionId);
    if (existing) {
      void focusSession(existing.id);
      return;
    }
    if (scope) void createTerminal(scope);
    else void createDefaultTerminal();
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
  findInTerminal: () => {
    const { focusedSessionId, appMode } = uiStore.get();
    if (appMode !== "workspace" || !focusedSessionId) return;
    uiStore.set({
      terminalFindOpen: true,
      paletteOpen: false,
      quickOpen: false,
      agentSessionsOpen: false,
      snippetsOpen: false,
    });
  },
  openSettings: () => openSettings(),
  toggleTheme: () => {
    const current = uiStore.get().theme;
    const next = current === "dark" || current === "modern-dark" ? "light" : "dark";
    setThemeMode(next);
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
  cyclePaneNext: () => cycleFocus(1),
  cyclePanePrev: () => cycleFocus(-1),
  cycleTerminalNext: () => void cycleTerminal(1),
  cycleTerminalPrev: () => void cycleTerminal(-1),
  splitRight: () => void splitFocused("horizontal"),
  splitDown: () => void splitFocused("vertical"),
  closePane: () => void closeFocused(),
  renameTerminal: () => renameFocusedTerminal(),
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
      const scope = currentScope();
      const projectId = target?.projectId || (!isUnbound(scope) ? scope : "");
      if (!projectId) {
        toast.message("Add or select a project first");
        return;
      }
      openFilesPanel(projectId);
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
      const scope = currentScope();
      const projectId = target?.projectId || (!isUnbound(scope) ? scope : "");
      if (!projectId) {
        toast.message("Add or select a project first");
        return;
      }
      openChangesReview(projectId);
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
    void import("../../wailsjs/go/main/App").then(({ RunAppExtensionCommand }) =>
      RunAppExtensionCommand("script-runner", "open", "").then(
        () => {
          // Title-bar chip opens from the extension; also nudge visibility via event.
          window.dispatchEvent(new CustomEvent("qterm:open-extension-chip", { detail: "script-runner:scripts" }));
        },
        (e) => toast.error(String((e as { message?: string })?.message || e || "Script runner unavailable")),
      ),
    );
  },
  browserPanel: () => {
    void import("@/features/git").then(async ({ resolveGitTarget }) => {
      const { openBrowserPanel } = await import("@/features/browser");
      const target = resolveGitTarget();
      const scope = currentScope();
      const projectId = target?.projectId || (!isUnbound(scope) ? scope : DEFAULT_SCOPE);
      openBrowserPanel(projectId);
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
        () => undefined,
        (e) => toast.error(String((e as { message?: string })?.message || e || "Could not toggle bot bubbles")),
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
        if (id) {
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

function handleIndexShortcut(e: KeyboardEvent): boolean {
  if (!(e.metaKey || e.ctrlKey) || e.shiftKey) return false;
  const idx = indexDigit(e);
  if (idx === null) return false;
  const state = uiStore.get();
  if (e.altKey) {
    // ⌘⌥1–9: focus session by index within the active project (or home scope).
    const focused = state.sessions.find((s) => s.id === state.focusedSessionId);
    const scope =
      focused && !isUnbound(focused.projectId)
        ? focused.projectId
        : !isUnbound(state.activeScope)
          ? state.activeScope
          : "";
    const list = state.sessions.filter((s) => (scope ? s.projectId === scope : isUnbound(s.projectId)));
    const target = list[idx];
    if (!target) return false;
    e.preventDefault();
    e.stopPropagation();
    void focusSession(target.id);
    return true;
  }
  // ⌘1–9: switch to project by index.
  const project = state.projects[idx];
  if (!project) return false;
  e.preventDefault();
  e.stopPropagation();
  void setActiveScope(project.id);
  const projSessions = state.sessions.filter((s) => s.projectId === project.id);
  const latest = projSessions[projSessions.length - 1];
  if (latest) void focusSession(latest.id);
  return true;
}

function isIndexShortcutEvent(e: KeyboardEvent): boolean {
  if (!(e.metaKey || e.ctrlKey) || e.shiftKey) return false;
  return indexDigit(e) !== null;
}

/**
 * Handle an app shortcut. Returns true if the event was consumed.
 * Safe to call from capture-phase window listeners and xterm custom key handlers.
 */
export function handleAppShortcut(e: KeyboardEvent): boolean {
  if (e.isComposing) return false;
  // Settings rebinding UI owns the event.
  if (isKeybindingCapturing()) return false;
  // First-run setup owns the keyboard until it finishes.
  if (uiStore.get().appMode === "setup") return false;

  const settings = uiStore.get().appMode === "settings";

  if (e.key === "Escape") {
    if (uiStore.get().terminalFindOpen) {
      e.preventDefault();
      e.stopPropagation();
      uiStore.set({ terminalFindOpen: false });
      const id = uiStore.get().focusedSessionId;
      if (id) {
        void import("@/features/terminal/sessionTerminals").then((m) => {
          m.clearSessionFind(id);
          m.focusTerminal(id);
        });
      }
      return true;
    }
    if (settings) {
      e.preventDefault();
      e.stopPropagation();
      closeSettings();
      return true;
    }
    if (uiStore.get().editorOverlay) {
      // Let open Radix dialogs/popovers or Monaco's find/suggest widgets handle Escape first.
      const target = e.target as HTMLElement | null;
      if (
        document.querySelector('[role="dialog"][data-state="open"]') ||
        target?.closest(".find-widget, .suggest-widget, .monaco-inputbox, [role='menu']")
      ) {
        return false;
      }
      e.preventDefault();
      e.stopPropagation();
      void closeEditorOverlayGuarded();
      return true;
    }
    return false;
  }

  const id = matchShortcut(e, uiStore.get().keybindings);
  if (id) {
    if (settings && metaFor(id).whenSettings === "block") return false;
    // Let Monaco handle ⌘/ (toggle line comment) while the code editor is focused.
    if (id === "openShortcuts" && (e.target as HTMLElement | null)?.closest(".monaco-editor")) {
      return false;
    }

    e.preventDefault();
    e.stopPropagation();
    void HANDLERS[id]();
    return true;
  }

  if (settings) return false;
  if (handleIndexShortcut(e)) return true;
  const snippet = matchSnippetChord(e, uiStore.get().snippets);
  if (!snippet) return false;
  e.preventDefault();
  e.stopPropagation();
  void insertSnippet(snippet);
  return true;
}

/** True when this key should be owned by the app (not the PTY / xterm). */
export function isAppShortcut(e: KeyboardEvent): boolean {
  if (e.isComposing) return false;
  if (isKeybindingCapturing()) return true;
  if (uiStore.get().appMode === "setup") return false;
  if (
    e.key === "Escape" &&
    (uiStore.get().appMode === "settings" ||
      uiStore.get().terminalFindOpen ||
      !!uiStore.get().editorOverlay)
  ) {
    return true;
  }
  return (
    matchShortcut(e, uiStore.get().keybindings) !== null ||
    isIndexShortcutEvent(e) ||
    matchSnippetChord(e, uiStore.get().snippets) !== null
  );
}
