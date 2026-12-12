import { useUI } from "@/store/ui";
import { FilesPanel } from "@/features/files";
import { GitPanel, gitToolkitScope, projectById } from "@/features/git";
import { ExtensionFrame, useAppExtensions } from "@/features/extensions";
import { SessionInspector } from "@/features/session-inspector";
import { resolveToolsProjectId } from "./toolsToggle";

/** Right tool panel body: session inspector, files, git, or extension slot. */
export function ToolPanelHost() {
  const view = useUI((s) => s.sidebarView);
  const gitPanelProjectId = useUI((s) => s.gitPanel?.projectId ?? null);
  const filesPanelProjectId = useUI((s) => s.filesPanel?.projectId ?? null);
  const focusedSessionId = useUI((s) => s.focusedSessionId);
  const focusedSessionProjectId = useUI(
    (s) => s.sessions.find((x) => x.id === s.focusedSessionId)?.projectId ?? ""
  );
  const focusedSessionCwd = useUI(
    (s) => s.sessions.find((x) => x.id === s.focusedSessionId)?.cwd ?? ""
  );
  const fallbackProjectId = useUI((s) => resolveToolsProjectId(s));
  const extensions = useAppExtensions();

  if (view === "session") {
    return <SessionInspector />;
  }

  if (view === "files") {
    const projectId = focusedSessionId ? fallbackProjectId : filesPanelProjectId || fallbackProjectId;
    if (!projectId) {
      return (
        <div className="px-3 py-4 text-[12.5px] text-muted-foreground">
          Select a project to browse files.
        </div>
      );
    }
    return <FilesPanel embedded projectIdOverride={projectId} />;
  }

  if (view === "git") {
    const targetId = focusedSessionId ? fallbackProjectId : gitPanelProjectId || fallbackProjectId;
    const project = targetId ? projectById(targetId) : undefined;
    const path =
      (project && focusedSessionProjectId === project.id && focusedSessionCwd) ||
      project?.path ||
      "";
    if (!project || !path) {
      return (
        <div className="px-3 py-4 text-[12.5px] text-muted-foreground">
          Select a project with Git to use this panel.
        </div>
      );
    }
    return (
      <div className="flex h-full min-h-0 flex-col overflow-hidden">
        <GitPanel
          projectId={project.id}
          path={path}
          rootPath={project.path}
          projectName={project.name}
          open
          scope={gitToolkitScope(path, project.path)}
        />
      </div>
    );
  }

  if (typeof view === "string" && view.startsWith("ext:")) {
    const parts = view.split(":");
    const extId = parts[1];
    const viewId = parts.slice(2).join(":");
    const ext = extensions.find((e) => e.id === extId);
    const slot = ext?.contributes?.sidebar?.find((s) => s.id === viewId);
    const project = fallbackProjectId ? projectById(fallbackProjectId) : undefined;
    if (!ext || !slot || !project) {
      return (
        <div className="px-3 py-4 text-[12.5px] text-muted-foreground">
          Extension panel unavailable.
        </div>
      );
    }
    return (
      <ExtensionFrame
        extensionId={ext.id}
        entry={slot.entry}
        context={{
          projectId: project.id,
          projectPath: project.path,
          projectName: project.name,
          sessionId: focusedSessionId,
        }}
        fill
        className="h-full min-h-full"
      />
    );
  }

  return null;
}
