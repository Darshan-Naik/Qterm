import { lazy, Suspense, useEffect, useMemo } from "react";
import { X } from "lucide-react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { GetConfig, ListProjects, ListSessions } from "../../../wailsjs/go/main/App";
import { ProjectDot } from "@/components/project";
import { Button } from "@/components/ui/button";
import { useTrafficInsetVar } from "@/hooks/useTrafficInset";
import { triggerAppFind } from "@/lib/findController";
import { handleTitlebarDoubleClick } from "@/lib/window";
import { isThemeMode, uiStore, useUI, type ProjectInfo, type SessionInfo } from "@/store/ui";
import { readPanelParams, type PanelWindowKind } from "./panelParams";
import { clearUndockedFlag, redockPanel, sessionUndockKey, type UndockKind } from "./undock";

const BrowserPanel = lazy(() =>
  import("@/features/browser/BrowserPanel").then((m) => ({ default: m.BrowserPanel }))
);
const DiffViewerOverlay = lazy(() =>
  import("@/features/diff/DiffViewerOverlay").then((m) => ({ default: m.DiffViewerOverlay }))
);
const ChangesReviewPanel = lazy(() =>
  import("@/features/review/ChangesReviewPanel").then((m) => ({ default: m.ChangesReviewPanel }))
);
const PaneLeaf = lazy(() =>
  import("@/features/panes/PaneLeaf").then((m) => ({ default: m.PaneLeaf }))
);

/** Secondary-window shell for undocked review / diff / browser / session. */
export function PanelWindow({ kind }: { kind: Exclude<PanelWindowKind, "prompt"> }) {
  useTrafficInsetVar();
  const params = useMemo(() => readPanelParams(), []);
  const sessions = useUI((s) => s.sessions);
  const projects = useUI((s) => s.projects);
  const session = sessions.find((s) => s.id === params.sessionId);
  const project = projects.find((p) => p.id === (session?.projectId ?? params.projectId));
  const panelKey: UndockKind =
    kind === "session" && params.sessionId ? sessionUndockKey(params.sessionId) : kind;

  // Read-only hydration: never call persistUIPrefs() from a secondary window.
  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const [cfg, projs, sess] = await Promise.all([GetConfig(), ListProjects(), ListSessions()]);
        if (!alive) return;
        const nextTheme = (cfg as { theme?: string } | null)?.theme;
        uiStore.set({
          ...(nextTheme && isThemeMode(nextTheme) ? { theme: nextTheme } : {}),
          projects: ((projs as ProjectInfo[]) || []).slice(),
          sessions: ((sess as SessionInfo[]) || []).slice(),
          uiReady: true,
        });
      } catch {
        /* ignore */
      }
    };
    void load();
    const offSessions = EventsOn("sessions:changed", () => {
      void ListSessions()
        .then((sess) => {
          if (alive) uiStore.set({ sessions: ((sess as SessionInfo[]) || []).slice() });
        })
        .catch(() => undefined);
    });
    return () => {
      alive = false;
      offSessions?.();
    };
  }, []);

  useEffect(() => {
    if (kind === "browser" && params.projectId) {
      uiStore.set({
        browserPanel: { projectId: params.projectId },
      });
    }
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
    const offFind = EventsOn("app:find", (target?: string) => {
      if (target && target !== panelKey && target !== kind) return;
      triggerAppFind();
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        e.stopPropagation();
        triggerAppFind();
      }
    };
    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () => {
      off?.();
      offFind?.();
      window.removeEventListener("keydown", onKeyDown, { capture: true });
    };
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
        <header
          className="flex h-[var(--titlebar-height)] shrink-0 items-center gap-2 border-b border-border/60 pr-2 transition-[padding] duration-200 ease-out titlebar-drag"
          style={{ paddingLeft: "var(--traffic-inset)" }}
          onDoubleClick={handleTitlebarDoubleClick}
        >
          <div className="flex min-w-0 flex-1 select-none items-center gap-1.5 text-[12px] font-medium text-foreground/90">
            {project ? <ProjectDot color={project.color} /> : null}
            <span className="truncate">{title}</span>
          </div>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-7 text-muted-foreground titlebar-no-drag"
            title="Close window"
            aria-label="Close window"
            onClick={() => void redockPanel(panelKey)}
          >
            <X className="size-3.5" />
          </Button>
        </header>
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
  kind: Exclude<PanelWindowKind, "prompt">;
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
        undocked
      />
    );
  }

  if (kind === "diff") {
    if (!params.projectId || !params.path) {
      return <Empty message="No diff selected." />;
    }
    return (
      <DiffViewerOverlay
        projectId={params.projectId}
        repoPath={params.repoPath || undefined}
        path={params.path}
        staged={params.staged === "1"}
        commit={params.commit}
        oldPath={params.oldPath}
        base={params.base}
        undocked
      />
    );
  }

  if (kind === "browser") {
    return <BrowserPanel embedded undocked />;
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
    <div className="flex h-full items-center justify-center px-4 text-[12px] text-muted-foreground">
      {message}
    </div>
  );
}
