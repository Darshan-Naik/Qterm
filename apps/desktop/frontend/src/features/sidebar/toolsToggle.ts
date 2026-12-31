import { parseFileTab } from "@/lib/panelTabs";
import { isUnbound } from "@/lib/sessions";
import { revealSidebar, toggledOpen } from "@/lib/sidebars";
import { workingSessionId } from "@/lib/workingSession";
import { uiStore, type SidebarView } from "@/store/ui";
import { openFilesPanel } from "@/features/files";
import { openGitToolkitAt, projectById } from "@/features/git";
import { openSessionInspector } from "@/features/session-inspector";
import {
  getLastToolsView,
  isToolsSidebarOpen,
  rememberToolsView,
} from "./toolsViewMemory";

export { isToolsSidebarOpen, rememberToolsView } from "./toolsViewMemory";

/** Shared project resolution across toolsToggle, ToolPanelTabs, and ToolPanelHost. */
export function resolveToolsProjectId(state = uiStore.get()): string | null {
  const session = state.sessions.find((x) => x.id === state.focusedSessionId);
  if (session) return !isUnbound(session.projectId) ? session.projectId : null;
  // A file in a bot's folder belongs to that bot, not the active project.
  const file = parseFileTab(state.focusedSessionId);
  if (file && !file.projectId && `/${file.path}`.includes("/bots/")) return null;
  if (
    state.activeScope &&
    !isUnbound(state.activeScope) &&
    state.projects.some((p) => p.id === state.activeScope)
  ) {
    return state.activeScope;
  }
  return null;
}

/** Close the right tools panel (nothing stays mounted on the right). */
export function closeToolsSidebar() {
  const s = uiStore.get();
  if (s.sidebarView !== "sessions") rememberToolsView(s.sidebarView);
  uiStore.set({
    sidebarView: "sessions",
    gitPanel: null,
    filesPanel: null,
  });
}

/** Open a specific tools section, or the last one when omitted. */
export function openToolsSidebar(view: SidebarView = getLastToolsView()) {
  const next = view === "sessions" || view === "browser" ? getLastToolsView() : view;
  rememberToolsView(next);
  if (isToolsSidebarOpen(uiStore.get().sidebarView)) revealSidebar("right");

  if (next === "session") {
    if (!workingSessionId(uiStore.get())) {
      uiStore.set({
        sidebarView: "session",
        gitPanel: null,
        filesPanel: null,
      });
      return;
    }
    openSessionInspector();
    return;
  }

  if (next === "files") {
    const id = resolveToolsProjectId();
    if (!id) {
      uiStore.set({
        sidebarView: "files",
        filesPanel: null,
        gitPanel: null,
      });
      return;
    }
    openFilesPanel(id);
    return;
  }

  if (next === "git") {
    const id = resolveToolsProjectId();
    if (!id || !projectById(id)) {
      uiStore.set({
        sidebarView: "git",
        gitPanel: null,
        filesPanel: null,
      });
      return;
    }
    void openGitToolkitAt(
      { projectId: id, paneId: `project:${id}`, view: "main" },
      uiStore.get().focusedSessionId
    );
    return;
  }

  if (typeof next === "string" && next.startsWith("ext:")) {
    uiStore.set({
      sidebarView: next,
      gitPanel: null,
      filesPanel: null,
    });
  }
}

/** Top-bar toggle: open last section, or close when already open. */
export function toggleToolsSidebar() {
  const open = toggledOpen("right");
  if (!open) closeToolsSidebar();
  else if (!isToolsSidebarOpen(uiStore.get().sidebarView)) openToolsSidebar(getLastToolsView());
}

/** Activate a section tab inside the right tools panel (idempotent). */
export function selectToolsSection(view: SidebarView) {
  openToolsSidebar(view);
}

/** Section tab click: activate section, or close if already active. */
export function toggleToolsSection(view: SidebarView) {
  const current = uiStore.get().sidebarView;
  if (current === view) {
    closeToolsSidebar();
    return;
  }
  openToolsSidebar(view);
}
