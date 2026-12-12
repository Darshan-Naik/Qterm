import { useMemo, type ReactNode } from "react";
import { Files, GitBranch, SquareStack } from "lucide-react";
import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useGitStatus } from "@/queries";
import { useUI } from "@/store/ui";
import { useAppExtensions } from "@/features/extensions";
import type { ExtensionInfo, ExtensionSidebarView } from "@/features/extensions";
import { resolveToolsProjectId, selectToolsSection } from "./toolsToggle";

type ExtSlot = {
  key: string;
  extension: ExtensionInfo;
  view: ExtensionSidebarView;
};

/** Flat underline section tabs inside the right tools panel; collapses labels when space is tight. */
export function ToolPanelTabs({
  compact = false,
  panelWidth,
}: {
  compact?: boolean;
  panelWidth?: number;
}) {
  const view = useUI((s) => s.sidebarView);
  const focusedSessionId = useUI((s) => s.focusedSessionId);
  const projectId = useUI((s) => resolveToolsProjectId(s));
  const gitPath = useUI((s) => {
    const session = s.sessions.find((x) => x.id === s.focusedSessionId);
    if (session?.cwd) return session.cwd;
    const pid = resolveToolsProjectId(s);
    return pid ? s.projects.find((p) => p.id === pid)?.path || "" : "";
  });
  const extensions = useAppExtensions();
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

  const totalTabs = 3 + extSlots.length;
  const iconOnly = compact || (panelWidth != null && panelWidth < totalTabs * 68);

  const tab = (
    id: string,
    label: string,
    tooltip: string,
    active: boolean,
    onClick: () => void,
    icon: ReactNode,
    disabled?: boolean
  ) => (
    <WithTooltip key={id} label={tooltip} side="bottom">
      <button
        type="button"
        disabled={disabled}
        aria-pressed={active}
        aria-label={label}
        className={cn(
          "relative flex h-full min-w-0 items-center justify-center gap-1.5 px-2 text-[12px] font-medium transition-colors",
          active
            ? "text-foreground"
            : "text-muted-foreground hover:text-foreground",
          disabled && "opacity-40"
        )}
        onClick={onClick}
      >
        {icon}
        {!iconOnly ? <span className="min-w-0 truncate">{label}</span> : null}
        {active ? (
          <span className="absolute inset-x-1.5 bottom-0 h-[2px] rounded-full bg-primary" aria-hidden />
        ) : null}
      </button>
    </WithTooltip>
  );

  const gitTooltip = !projectId
    ? "Add a project to use Git"
    : !isGit
      ? "Current folder is not a Git repository"
      : "Git";

  return (
    <nav
      className="flex h-8 shrink-0 items-stretch gap-0.5 overflow-hidden border-b border-border/60 px-1"
      aria-label="Tool sections"
    >
      {tab(
        "files",
        "Files",
        projectId ? "Project files" : "Add a project to browse files",
        view === "files",
        () => selectToolsSection("files"),
        <Files className="size-3.5 shrink-0" />,
        !projectId && view !== "files"
      )}
      {tab(
        "git",
        "Git",
        gitTooltip,
        view === "git",
        () => selectToolsSection("git"),
        <GitBranch className="size-3.5 shrink-0" />,
        (!projectId || !isGit) && view !== "git"
      )}
      {tab(
        "session",
        "Session",
        focusedSessionId ? "Session inspector" : "Focus a session to inspect it",
        view === "session",
        () => selectToolsSection("session"),
        <SquareStack className="size-3.5 shrink-0" />,
        !focusedSessionId && view !== "session"
      )}
      {extSlots.map((slot) =>
        tab(
          slot.key,
          slot.view.title,
          slot.view.title,
          view === slot.key,
          () => selectToolsSection(slot.key),
          <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide">
            {(slot.view.title || "?").slice(0, 2)}
          </span>
        )
      )}
    </nav>
  );
}
