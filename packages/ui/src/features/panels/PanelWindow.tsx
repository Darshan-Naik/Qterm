import { lazy, Suspense, useEffect, useMemo } from "react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { useTrafficInsetVar } from "@/hooks/useTrafficInset";
import { panelTabId } from "@/lib/panelTabs";
import { uiStore, useUI } from "@/store/ui";
import { PanelWindowHeader } from "./PanelWindowHeader";
import { readPanelParams, type PanelWindowKind } from "./panelParams";
import { TabWindow } from "./TabWindow";
import { clearUndockedFlag, redockPanel, sessionUndockKey, type UndockKind } from "./undock";
import { usePanelFind } from "./usePanelFind";
import { usePanelHydration } from "./usePanelHydration";

const BrowserPanel = lazy(() =>
  import("@/features/browser/BrowserPanel").then((m) => ({ default: m.BrowserPanel }))
);
const DiffPanel = lazy(() => import("@/features/diff/DiffPanel").then((m) => ({ default: m.DiffPanel })));
const ChangesReviewPanel = lazy(() =>
  import("@/features/review/ChangesReviewPanel").then((m) => ({ default: m.ChangesReviewPanel }))
);
const PaneLeaf = lazy(() =>
  import("@/features/panes/PaneLeaf").then((m) => ({ default: m.PaneLeaf }))
);

/** Secondary-window shell for a session, the browser, or a linked review or diff on its own. */
export function PanelWindow({ kind }: { kind: Exclude<PanelWindowKind, "prompt"> }) {
  return kind === "tab" ? <TabWindow /> : <PanelWindowShell kind={kind} />;
}

function PanelWindowShell({ kind }: { kind: Exclude<PanelWindowKind, "prompt" | "tab"> }) {
  useTrafficInsetVar();
  const params = useMemo(() => readPanelParams(), []);
  const sessions = useUI((s) => s.sessions);
  const projects = useUI((s) => s.projects);
  const session = sessions.find((s) => s.id === params.sessionId);
  const project = projects.find((p) => p.id === (session?.projectId ?? params.projectId));
  const panelKey: UndockKind =
    kind === "session" && params.sessionId ? sessionUndockKey(params.sessionId) : kind;

  usePanelHydration();
  usePanelFind(panelKey);

  useEffect(() => {
    if (kind === "session" && params.sessionId) {
      uiStore.set({
        focusedPaneId: `undock-session:${params.sessionId}`,
        focusedSessionId: params.sessionId,
      });
    }
    const off = EventsOn("panel:closed", (payload: { kind?: string }) => {
      if (payload?.kind === panelKey) {
        clearUndockedFlag(panelKey);
      }
    });
    return () => off?.();
  }, [kind, panelKey, params.projectId, params.sessionId]);

  const title = useMemo(() => {
    if (kind === "review") return "Review changes";
    if (kind === "diff") return params.path?.split("/").pop() || "Diff";
    if (kind === "browser") return "Browser";
    if (kind === "session") {
      const name = sessions.find((s) => s.id === params.sessionId)?.name;
      return name || "Session";
    }
    return "Qterm";
  }, [kind, params.path, params.sessionId, sessions]);

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-background text-foreground">
      {kind !== "browser" ? (
        <PanelWindowHeader title={title} color={project?.color} onClose={() => void redockPanel(panelKey)} />
      ) : null}
      <div className="min-h-0 min-w-0 flex-1 overflow-hidden">
        <Suspense fallback={null}>
          <PanelBody kind={kind} params={params} />
        </Suspense>
      </div>
    </div>
  );
}

function PanelBody({
  kind,
  params,
}: {
  kind: Exclude<PanelWindowKind, "prompt" | "tab">;
  params: Record<string, string>;
}) {
  if (kind === "review") {
    if (!params.projectId) {
      return <Empty message="Pick a project to review." />;
    }
    return (
      <ChangesReviewPanel
        projectId={params.projectId}
        repoPath={params.repoPath || undefined}
      />
    );
  }

  if (kind === "diff") {
    if (!params.projectId || !params.path) {
      return <Empty message="No diff selected." />;
    }
    const diff = {
      projectId: params.projectId,
      repoPath: params.repoPath || undefined,
      path: params.path,
      staged: params.staged === "1",
      commit: params.commit,
      oldPath: params.oldPath,
      base: params.base,
    };
    return <DiffPanel {...diff} tabId={panelTabId({ kind: "diff", ...diff })} />;
  }

  if (kind === "browser") {
    return params.projectId ? <BrowserPanel embedded undocked projectId={params.projectId} /> : <Empty message="No project selected." />;
  }

  if (kind === "session") {
    if (!params.sessionId) {
      return <Empty message="No session selected." />;
    }
    return (
      <div className="flex h-full min-h-0 flex-col">
        <PaneLeaf
          paneId={`undock-session:${params.sessionId}`}
          sessionId={params.sessionId}
          undocked
        />
      </div>
    );
  }

  return null;
}

function Empty({ message }: { message: string }) {
  return (
    <div className="flex h-full items-center justify-center px-4 text-xs text-muted-foreground">
      {message}
    </div>
  );
}
