import { isUnbound } from "@/lib/sessions";
import { uiStore, type SidebarView } from "@/store/ui";
import { openBrowserPanel } from "@/features/browser";
import { openFilesPanel } from "@/features/files";
import { openGitToolkitAt, projectById } from "@/features/git";
import { openSessionInspector } from "@/features/session-inspector";
import {
  getLastToolsView,
  isToolsSidebarOpen,
  rememberToolsView,
} from "./toolsViewMemory";

export { isToolsSidebarOpen, rememberToolsView } from "./toolsViewMemory";

function resolveProjectId(): string | null {
  const s = uiStore.get();
  const session = s.sessions.find((x) => x.id === s.focusedSessionId);
  if (session && !isUnbound(session.projectId)) return session.projectId;
  if (s.activeScope && !isUnbound(s.activeScope) && projectById(s.activeScope)) {
    return s.activeScope;
  }
  return s.projects[0]?.id ?? null;
}

/** Close the right tools panel (nothing stays mounted on the right). */
export function closeToolsSidebar() {
  const s = uiStore.get();
  if (s.sidebarView !== "sessions") rememberToolsView(s.sidebarView);
  uiStore.set({
    sidebarView: "sessions",
    gitPanel: null,
    filesPanel: null,
    browserPanel: null,
  });
}

/** Open a specific tools section, or the last one when omitted. */
export function openToolsSidebar(view: SidebarView = getLastToolsView()) {
  const next = view === "sessions" ? getLastToolsView() : view;
  rememberToolsView(next);

  if (next === "session") {
    if (!uiStore.get().focusedSessionId) {
      return openToolsSidebar("files");
    }
    openSessionInspector();
    return;
  }

  if (next === "files") {
    const id = resolveProjectId();
    if (!id) {
      uiStore.set({
        sidebarView: "files",
        filesPanel: null,
        browserPanel: null,
        gitPanel: null,
      });
      return;
    }
    openFilesPanel(id);
    return;
  }

  if (next === "browser") {
    const id = resolveProjectId();
    if (!id) {
      uiStore.set({
        sidebarView: "browser",
        browserPanel: null,
        filesPanel: null,
        gitPanel: null,
      });
      return;
    }
    openBrowserPanel(id);
    return;
  }

  if (next === "git") {
    const id = resolveProjectId();
    if (!id) return;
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
      browserPanel: null,
    });
  }
}

/** Top-bar toggle: open last section, or close when already open. */
export function toggleToolsSidebar() {
  if (isToolsSidebarOpen(uiStore.get().sidebarView)) {
    closeToolsSidebar();
    return;
  }
  openToolsSidebar(getLastToolsView());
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
