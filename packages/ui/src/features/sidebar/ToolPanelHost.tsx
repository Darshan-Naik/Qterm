import { lazy, Suspense, useMemo, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Files, GitBranch, Puzzle } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { useBotSpace } from "@/hooks/useBotSpace";
import { botOfTab } from "@/lib/botSpace";
import { quick } from "@/lib/motion";
import { gitFolder, projectCheckout, splitCheckoutId } from "@/lib/checkout";
import { workingSessionId } from "@/lib/workingSession";
import { useUI } from "@/store/ui";
import { projectById } from "@/features/git/gitScope";
import { ExtensionBoundary } from "@/features/extensions/ExtensionBoundary";
import { useActiveExtensions, useExtensionsReady } from "@/features/extensions/store";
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
  const focusedIsSession = useUI((s) => s.sessions.some((x) => x.id === s.focusedSessionId));
  const space = useBotSpace();
  const tabBot = useMemo(() => botOfTab(focusedSessionId, space), [focusedSessionId, space]);
  const workingId = useUI(workingSessionId) || tabBot?.sessionId || null;
  const resolvedProjectId = useUI((s) => resolveToolsProjectId(s));
  // A bot's file or schedule belongs to the bot, not the active project.
  const fallbackProjectId = tabBot && !focusedIsSession ? null : resolvedProjectId;
  const gitProjectId = focusedSessionId ? fallbackProjectId : gitPanelProjectId || fallbackProjectId;
  const gitPath = useUI((s) => (gitProjectId ? gitFolder(s, gitProjectId, s.focusedSessionId) : ""));
  const gitWorktree = useUI((s) => (gitProjectId ? splitCheckoutId(projectCheckout(s, gitProjectId)).worktree : ""));
  // At Home there is nothing to browse, whatever was open before.
  const atHome = !!focusedSessionId && !fallbackProjectId;
  const filesProjectId = atHome ? null : filesPanelProjectId || fallbackProjectId;
  const filesCheckout = useUI((s) => (filesProjectId ? projectCheckout(s, filesProjectId) : null));
  const extensions = useActiveExtensions();
  const extensionsReady = useExtensionsReady();

  let content: ReactNode = null;
  if (view === "session") {
    content = <SessionInspector />;
  } else if (view === "files") {
    content = !filesCheckout ? (
      <div className="p-3">
        <EmptyState look="compact" icon={Files} title="No project selected" description="Pick a project to browse its files." />
      </div>
    ) : (
      <FilesPanel embedded checkout={filesCheckout} />
    );
  } else if (view === "git") {
    const project = gitProjectId ? projectById(gitProjectId) : undefined;
    content = !project || !gitPath ? (
      <div className="p-3">
        <EmptyState look="compact" icon={GitBranch} title="No Git repository" description="Pick a Git project to view changes." />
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
    // Left open at the last quit, it waits for the extensions to load.
    content = !extensionsReady ? (
      <div className="flex-1" />
    ) : !ext || !slot || !project ? (
      <div className="p-3">
        <EmptyState look="compact" icon={Puzzle} title="Panel unavailable" description="Pick a project to open this view." />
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
  // Another project in front is another panel: it fades in rather than swapping under the eye.
  const shownProjectId = view === "files" ? filesProjectId : view === "git" ? gitProjectId : fallbackProjectId;

  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.div
        key={`${view}:${shownProjectId ?? ""}`}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0 }}
        transition={quick}
        className="flex h-full min-h-0 flex-1 flex-col overflow-hidden"
      >
        <Suspense fallback={null}>{content}</Suspense>
      </motion.div>
    </AnimatePresence>
  );
}
