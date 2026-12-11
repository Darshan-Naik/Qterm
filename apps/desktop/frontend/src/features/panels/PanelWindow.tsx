import { useEffect } from "react";
import { X } from "lucide-react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { Button } from "@/components/ui/button";
import { BrowserPanel } from "@/features/browser";
import { DiffViewerOverlay } from "@/features/diff";
import { ChangesReviewPanel } from "@/features/review";
import { PaneLeaf } from "@/features/panes/PaneLeaf";
import { hydrateWorkspace } from "@/app/hydrateWorkspace";
import { applyTheme, uiStore, useUI } from "@/store/ui";
import { readPanelParams, type PanelWindowKind } from "./panelParams";
import { redockPanel } from "./undock";

/** Secondary-window shell for undocked review / diff / browser / session. */
export function PanelWindow({ kind }: { kind: Exclude<PanelWindowKind, "prompt"> }) {
  const params = readPanelParams();
  const theme = useUI((s) => s.theme);

  useEffect(() => {
    void hydrateWorkspace();
  }, []);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    if (kind === "browser" && params.projectId) {
      uiStore.set({
        browserPanel: { projectId: params.projectId },
        sidebarView: "browser",
      });
    }
    const off = EventsOn("panel:closed", (payload: { kind?: string }) => {
      if (payload?.kind === kind) {
        void redockPanel(kind);
      }
    });
    return () => off?.();
  }, [kind, params.projectId]);

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-background text-foreground">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-border/60 px-3 titlebar-drag">
        <div className="min-w-0 flex-1 truncate text-[12px] font-medium titlebar-no-drag">
          {titleFor(kind, params)}
        </div>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-7 titlebar-no-drag"
          title="Close window"
          onClick={() => void redockPanel(kind)}
        >
          <X className="size-3.5" />
        </Button>
      </div>
      <div className="min-h-0 min-w-0 flex-1 overflow-hidden">
        <PanelBody kind={kind} params={params} />
      </div>
    </div>
  );
}

function titleFor(kind: string, params: Record<string, string>): string {
  if (kind === "review") return "Review";
  if (kind === "diff") return params.path?.split("/").pop() || "Diff";
  if (kind === "browser") return "Browser";
  if (kind === "session") {
    const name = uiStore.get().sessions.find((s) => s.id === params.sessionId)?.name;
    return name || "Session";
  }
  return "Qterm";
}

function PanelBody({
  kind,
  params,
}: {
  kind: Exclude<PanelWindowKind, "prompt">;
  params: Record<string, string>;
}) {
  const sessionName = useUI((s) =>
    kind === "session" ? s.sessions.find((x) => x.id === params.sessionId)?.name : null
  );

  if (kind === "review") {
    if (!params.projectId) {
      return <Empty message="Pick a project to review." />;
    }
    return <ChangesReviewPanel projectId={params.projectId} undocked />;
  }

  if (kind === "diff") {
    if (!params.projectId || !params.path) {
      return <Empty message="No diff selected." />;
    }
    return (
      <DiffViewerOverlay
        projectId={params.projectId}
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
        {sessionName ? (
          <p className="sr-only">{sessionName}</p>
        ) : null}
        <PaneLeaf
          paneId={`undock-session:${params.sessionId}`}
          sessionId={params.sessionId}
          showSidebarToggle={false}
          trafficInset={false}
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
