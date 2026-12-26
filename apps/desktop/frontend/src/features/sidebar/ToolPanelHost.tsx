import { lazy, Suspense, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { MOTION_EASE } from "@/lib/motion";
import { useUI } from "@/store/ui";
import { gitToolkitScope, projectById } from "@/features/git/gitScope";
import { useAppExtensions } from "@/features/extensions/store";
import { resolveToolsProjectId } from "./toolsToggle";

const FilesPanel = lazy(() => import("@/features/files/FilesPanel").then((m) => ({ default: m.FilesPanel })));
const GitPanel = lazy(() => import("@/features/git/GitPanel").then((m) => ({ default: m.GitPanel })));
const ExtensionFrame = lazy(() =>
  import("@/features/extensions/ExtensionFrame").then((m) => ({ default: m.ExtensionFrame }))
);
const SessionInspector = lazy(() =>
  import("@/features/session-inspector/SessionInspector").then((m) => ({ default: m.SessionInspector }))
);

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

  let content: ReactNode = null;
  if (view === "session") {
    content = <SessionInspector />;
  } else if (view === "files") {
    const projectId = focusedSessionId ? fallbackProjectId : filesPanelProjectId || fallbackProjectId;
    content = !projectId ? (
      <div className="px-3 py-4 text-[12.5px] text-muted-foreground">
        Select a project to browse files.
      </div>
    ) : (
      <FilesPanel embedded projectIdOverride={projectId} />
    );
  } else if (view === "git") {
    const targetId = focusedSessionId ? fallbackProjectId : gitPanelProjectId || fallbackProjectId;
    const project = targetId ? projectById(targetId) : undefined;
    const path =
      (project && focusedSessionProjectId === project.id && focusedSessionCwd) ||
      project?.path ||
      "";
    content = !project || !path ? (
      <div className="px-3 py-4 text-[12.5px] text-muted-foreground">
        Select a project with Git to use this panel.
      </div>
    ) : (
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
  } else if (typeof view === "string" && view.startsWith("ext:")) {
    const parts = view.split(":");
    const extId = parts[1];
    const viewId = parts.slice(2).join(":");
    const ext = extensions.find((e) => e.id === extId);
    const slot = ext?.contributes?.sidebar?.find((s) => s.id === viewId);
    const project = fallbackProjectId ? projectById(fallbackProjectId) : undefined;
    content = !ext || !slot || !project ? (
      <div className="px-3 py-4 text-[12.5px] text-muted-foreground">
        Extension panel unavailable.
      </div>
    ) : (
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

  if (!content) return null;

  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.div
        key={String(view)}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.15, ease: MOTION_EASE }}
        className="flex h-full min-h-0 flex-1 flex-col overflow-hidden"
      >
        <Suspense fallback={null}>{content}</Suspense>
      </motion.div>
    </AnimatePresence>
  );
}
