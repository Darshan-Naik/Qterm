import { useMemo, type ReactNode } from "react";
import { Files, FolderTree, GitBranch, Globe, SquareStack } from "lucide-react";
import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { isUnbound } from "@/lib/sessions";
import { useGitStatus } from "@/queries";
import { uiStore, useUI } from "@/store/ui";
import { closeFilesPanel, openFilesPanel } from "@/features/files";
import { closeBrowserPanel, openBrowserPanel } from "@/features/browser";
import { closeGitToolkit, openGitToolkitAt, projectById } from "@/features/git";
import { openSessionInspector } from "@/features/session-inspector";
import { useAppExtensions } from "@/features/extensions";
import type { ExtensionInfo, ExtensionSidebarView } from "@/features/extensions";

type ExtSlot = {
  key: string;
  extension: ExtensionInfo;
  view: ExtensionSidebarView;
};

function resolveProjectId(): string | null {
  const s = uiStore.get();
  const session = s.sessions.find((x) => x.id === s.focusedSessionId);
  if (session && !isUnbound(session.projectId)) return session.projectId;
  if (s.activeScope && !isUnbound(s.activeScope) && projectById(s.activeScope)) {
    return s.activeScope;
  }
  return s.projects[0]?.id ?? null;
}

function closeToolPanel() {
  uiStore.set({
    sidebarView: "sessions",
    gitPanel: null,
    filesPanel: null,
    browserPanel: null,
  });
}

/** Far-right icon strip: toggles files / git / browser / session / extension panels. */
export function ToolActivityRail() {
  const view = useUI((s) => s.sidebarView);
  const projects = useUI((s) => s.projects);
  const focusedSessionId = useUI((s) => s.focusedSessionId);
  const sessions = useUI((s) => s.sessions);
  const extensions = useAppExtensions();

  const projectId = useMemo(() => {
    const session = sessions.find((x) => x.id === focusedSessionId);
    if (session && !isUnbound(session.projectId)) return session.projectId;
    return projects[0]?.id ?? null;
  }, [sessions, focusedSessionId, projects]);

  const project = projectId ? projects.find((p) => p.id === projectId) : undefined;
  const session = sessions.find((s) => s.id === focusedSessionId);
  const gitPath = session?.cwd || project?.path || "";
  const { data: gitData } = useGitStatus(gitPath || undefined);
  const isGit = !!(gitData as { isRepo?: boolean } | undefined)?.isRepo;

  const extSlots = useMemo(() => {
    const out: ExtSlot[] = [];
    for (const ext of extensions) {
      if (!ext.enabled) continue;
      for (const slot of ext.contributes?.sidebar || []) {
        if ((slot.placement || "tab") !== "tab") continue;
        if (slot.when === "git" && !isGit) continue;
        out.push({ key: `ext:${ext.id}:${slot.id}`, extension: ext, view: slot });
      }
    }
    out.sort((a, b) => (a.view.order || 0) - (b.view.order || 0));
    return out;
  }, [extensions, isGit]);

  const goSession = () => {
    if (view === "session") {
      closeToolPanel();
      return;
    }
    openSessionInspector();
  };

  const goFiles = () => {
    if (view === "files") {
      closeFilesPanel();
      return;
    }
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
  };

  const goBrowser = () => {
    if (view === "browser") {
      closeBrowserPanel();
      return;
    }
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
  };

  const goGit = () => {
    if (view === "git") {
      closeGitToolkit();
      return;
    }
    const id = resolveProjectId();
    if (!id) return;
    void openGitToolkitAt({ projectId: id, paneId: `project:${id}`, view: "main" }, focusedSessionId);
  };

  const goExt = (key: string) => {
    if (view === key) {
      closeToolPanel();
      return;
    }
    uiStore.set({
      sidebarView: key,
      gitPanel: null,
      filesPanel: null,
      browserPanel: null,
    });
  };

  const btn = (
    id: string,
    label: string,
    active: boolean,
    onClick: () => void,
    icon: ReactNode,
    disabled?: boolean
  ) => (
    <WithTooltip key={id} label={label} side="left">
      <button
        type="button"
        disabled={disabled}
        aria-pressed={active}
        className={cn(
          "flex size-8 items-center justify-center rounded-md transition-colors",
          active
            ? "bg-sidebar-accent text-sidebar-foreground"
            : "text-muted-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
          disabled && "opacity-40"
        )}
        onClick={onClick}
      >
        {icon}
      </button>
    </WithTooltip>
  );

  return (
    <nav
      className="flex w-10 shrink-0 flex-col items-center gap-1 border-l border-sidebar-border/60 bg-sidebar py-2"
      aria-label="Tool panels"
    >
      {btn(
        "session",
        "Session",
        view === "session",
        goSession,
        <SquareStack className="size-4" />,
        !focusedSessionId
      )}
      {btn("files", "Files", view === "files", goFiles, <Files className="size-4" />, !projectId)}
      {btn("browser", "Browser", view === "browser", goBrowser, <Globe className="size-4" />, !projectId)}
      {btn(
        "git",
        "Git",
        view === "git",
        goGit,
        isGit ? <GitBranch className="size-4" /> : <FolderTree className="size-4" />,
        !projectId || !isGit
      )}
      {extSlots.length > 0 ? <div className="my-1 h-px w-5 bg-sidebar-border/70" /> : null}
      {extSlots.map((slot) =>
        btn(
          slot.key,
          slot.view.title,
          view === slot.key,
          () => goExt(slot.key),
          <span className="text-[10px] font-semibold uppercase tracking-wide">
            {(slot.view.title || "?").slice(0, 2)}
          </span>
        )
      )}
    </nav>
  );
}
