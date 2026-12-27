import { lazy, Suspense, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { MOTION_EASE } from "@/lib/motion";
import { gitFolder, projectCheckout, splitCheckoutId } from "@/lib/checkout";
import { workingSessionId } from "@/lib/workingSession";
import { useUI } from "@/store/ui";
import { projectById } from "@/features/git/gitScope";
import { ExtensionBoundary } from "@/features/extensions/ExtensionBoundary";
import { useActiveExtensions } from "@/features/extensions/store";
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
  const workingId = useUI(workingSessionId);
  const fallbackProjectId = useUI((s) => resolveToolsProjectId(s));
  const gitProjectId = focusedSessionId ? fallbackProjectId : gitPanelProjectId || fallbackProjectId;
  const gitPath = useUI((s) => (gitProjectId ? gitFolder(s, gitProjectId, s.focusedSessionId) : ""));
  const gitWorktree = useUI((s) => (gitProjectId ? splitCheckoutId(projectCheckout(s, gitProjectId)).worktree : ""));
  // At Home there is nothing to browse, whatever was open before.
  const atHome = !!focusedSessionId && !fallbackProjectId;
  const filesProjectId = atHome ? null : filesPanelProjectId || fallbackProjectId;
  const filesCheckout = useUI((s) => (filesProjectId ? projectCheckout(s, filesProjectId) : null));
  const extensions = useActiveExtensions();

  let content: ReactNode = null;
  if (view === "session") {
    content = <SessionInspector />;
  } else if (view === "files") {
    content = !filesCheckout ? (
      <div className="px-3 py-4 text-[12.5px] text-muted-foreground">
        Select a project to browse files.
      </div>
    ) : (
      <FilesPanel embedded checkout={filesCheckout} />
    );
  } else if (view === "git") {
    const project = gitProjectId ? projectById(gitProjectId) : undefined;
    content = !project || !gitPath ? (
      <div className="px-3 py-4 text-[12.5px] text-muted-foreground">
        Select a project with Git to use this panel.
      </div>
    ) : (
      <div className="flex h-full min-h-0 flex-col overflow-hidden">
        <GitPanel
          projectId={project.id}
          path={gitPath}
          rootPath={gitWorktree ? project.path : gitPath}
          projectName={project.name}
          open
          scope={gitWorktree ? "worktree" : "root"}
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
      <div className="min-h-0 flex-1" data-extension-section={`${extId}:${viewId}`}>
        <ExtensionBoundary extensionId={ext.id}>
          <ExtensionFrame
            extensionId={ext.id}
            entry={slot.entry}
            kind="sidebar"
            viewId={slot.id}
            title={slot.title}
            params={{
              projectId: project.id,
              projectPath: project.path,
              projectName: project.name,
              cwd: gitPath,
              sessionId: workingId,
            }}
          />
        </ExtensionBoundary>
      </div>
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
