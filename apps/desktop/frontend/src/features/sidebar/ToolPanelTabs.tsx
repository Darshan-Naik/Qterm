import { useMemo, type ReactNode } from "react";
import { Files, FolderTree, GitBranch, Globe, SquareStack } from "lucide-react";
import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { isUnbound } from "@/lib/sessions";
import { useGitStatus } from "@/queries";
import { useUI } from "@/store/ui";
import { useAppExtensions } from "@/features/extensions";
import type { ExtensionInfo, ExtensionSidebarView } from "@/features/extensions";
import { toggleToolsSection } from "./toolsToggle";

type ExtSlot = {
  key: string;
  extension: ExtensionInfo;
  view: ExtensionSidebarView;
};

/** Horizontal section tabs inside the single right tools panel. */
export function ToolPanelTabs() {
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

  const tab = (
    id: string,
    label: string,
    active: boolean,
    onClick: () => void,
    icon: ReactNode,
    disabled?: boolean
  ) => (
    <WithTooltip key={id} label={label} side="bottom">
      <button
        type="button"
        disabled={disabled}
        aria-pressed={active}
        aria-label={label}
        className={cn(
          "flex size-7 items-center justify-center rounded-md transition-colors",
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
      className="flex h-9 shrink-0 items-center gap-0.5 border-b border-sidebar-border/60 px-1.5"
      aria-label="Tool sections"
    >
      {tab(
        "session",
        "Session",
        view === "session",
        () => toggleToolsSection("session"),
        <SquareStack className="size-3.5" />,
        !focusedSessionId
      )}
      {tab(
        "files",
        "Files",
        view === "files",
        () => toggleToolsSection("files"),
        <Files className="size-3.5" />,
        !projectId
      )}
      {tab(
        "browser",
        "Browser",
        view === "browser",
        () => toggleToolsSection("browser"),
        <Globe className="size-3.5" />,
        !projectId
      )}
      {tab(
        "git",
        "Git",
        view === "git",
        () => toggleToolsSection("git"),
        isGit ? <GitBranch className="size-3.5" /> : <FolderTree className="size-3.5" />,
        !projectId || !isGit
      )}
      {extSlots.length > 0 ? <div className="mx-0.5 h-4 w-px bg-sidebar-border/70" /> : null}
      {extSlots.map((slot) =>
        tab(
          slot.key,
          slot.view.title,
          view === slot.key,
          () => toggleToolsSection(slot.key),
          <span className="text-[10px] font-semibold uppercase tracking-wide">
            {(slot.view.title || "?").slice(0, 2)}
          </span>
        )
      )}
    </nav>
  );
}
