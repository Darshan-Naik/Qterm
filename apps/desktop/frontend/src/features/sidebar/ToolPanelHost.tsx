import { isUnbound } from "@/lib/sessions";
import { useUI } from "@/store/ui";
import { FilesPanel } from "@/features/files";
import { BrowserPanel } from "@/features/browser";
import { GitPanel, gitToolkitScope, projectById } from "@/features/git";
import { ExtensionFrame, useAppExtensions } from "@/features/extensions";
import { SessionInspector } from "@/features/session-inspector";

function sessionProjectId(
  focusedSessionId: string | null,
  sessions: { id: string; projectId: string }[],
  projects: { id: string }[]
): string | null {
  const session = sessions.find((s) => s.id === focusedSessionId);
  if (session && !isUnbound(session.projectId)) return session.projectId;
  return projects[0]?.id ?? null;
}

/** Right tool panel body: session inspector, files, git, browser, or extension slot. */
export function ToolPanelHost() {
  const view = useUI((s) => s.sidebarView);
  const sessions = useUI((s) => s.sessions);
  const gitPanel = useUI((s) => s.gitPanel);
  const filesPanel = useUI((s) => s.filesPanel);
  const browserPanel = useUI((s) => s.browserPanel);
  const focusedSessionId = useUI((s) => s.focusedSessionId);
  const projects = useUI((s) => s.projects);
  const extensions = useAppExtensions();

  if (view === "session") {
    return <SessionInspector />;
  }

  if (view === "files") {
    if (!filesPanel) {
      return (
        <div className="px-3 py-4 text-[12.5px] text-muted-foreground">
          Add a project to browse files.
        </div>
      );
    }
    return <FilesPanel embedded />;
  }

  if (view === "browser") {
    if (!browserPanel) {
      return (
        <div className="px-3 py-4 text-[12.5px] text-muted-foreground">
          Add a project to track browser tabs.
        </div>
      );
    }
    return <BrowserPanel embedded />;
  }

  if (view === "git") {
    const project = gitPanel ? projectById(gitPanel.projectId) : undefined;
    const session = sessions.find((s) => s.id === focusedSessionId);
    const path =
      (session && project && session.projectId === project.id && session.cwd) ||
      project?.path ||
      "";
    if (!project || !path) {
      return (
        <div className="px-3 py-4 text-[12.5px] text-muted-foreground">
          Open a project with git to use this panel.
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
    const project =
      projects.find((p) => p.id === sessionProjectId(focusedSessionId, sessions, projects)) ||
      projects[0];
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
        minHeight={200}
        className="h-full min-h-full"
      />
    );
  }

  return null;
}
