import { useMemo, type ReactNode } from "react";
import { motion } from "motion/react";
import { Files, GitBranch, SquareStack } from "lucide-react";
import { WithTooltip } from "@/components/ui/tooltip";
import { MOTION_SPRING_PILL } from "@/lib/motion";
import { isUnbound } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { useGitStatus } from "@/queries";
import { useUI } from "@/store/ui";
import {
  APP_TAB_ORDER,
  DEFAULT_EXTENSION_TAB_ORDER,
  ExtensionIcon,
  useExtensionSidebarViews,
} from "@/features/extensions";
import { resolveToolsProjectId, selectToolsSection } from "./toolsToggle";

type OrderedTab = {
  id: string;
  order: number;
  label: string;
  tooltip: string;
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  disabled?: boolean;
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
    if (session) {
      if (isUnbound(session.projectId)) return "";
      return session.cwd || s.projects.find((p) => p.id === session.projectId)?.path || "";
    }
    const pid = resolveToolsProjectId(s);
    return pid ? s.projects.find((p) => p.id === pid)?.path || "" : "";
  });
  const { data: gitData } = useGitStatus(gitPath || undefined);
  const isGit = !!(gitData as { isRepo?: boolean } | undefined)?.isRepo;
  const rightViews = useExtensionSidebarViews("right", isGit);

  const extTabs = useMemo(
    () => rightViews.filter((v) => v.placement === "tab"),
    [rightViews]
  );

  const gitTooltip = !projectId
    ? "Add a project to use Git"
    : !isGit
      ? "Current folder is not a Git repository"
      : "Git";

  const tabs: OrderedTab[] = useMemo(() => {
    const items: OrderedTab[] = [
      {
        id: "files",
        order: APP_TAB_ORDER.files,
        label: "Files",
        tooltip: projectId ? "Project files" : "Add a project to browse files",
        active: view === "files",
        onClick: () => selectToolsSection("files"),
        icon: <Files className="size-3.5 shrink-0" />,
        disabled: !projectId && view !== "files",
      },
      {
        id: "git",
        order: APP_TAB_ORDER.git,
        label: "Git",
        tooltip: gitTooltip,
        active: view === "git",
        onClick: () => selectToolsSection("git"),
        icon: <GitBranch className="size-3.5 shrink-0" />,
        disabled: (!projectId || !isGit) && view !== "git",
      },
      {
        id: "session",
        order: APP_TAB_ORDER.session,
        label: "Session",
        tooltip: focusedSessionId ? "Session inspector" : "Focus a session to inspect it",
        active: view === "session",
        onClick: () => selectToolsSection("session"),
        icon: <SquareStack className="size-3.5 shrink-0" />,
        disabled: !focusedSessionId && view !== "session",
      },
      ...extTabs.map((slot) => {
        const key = `ext:${slot.extension.id}:${slot.view.id}`;
        return {
          id: key,
          order: slot.view.order ?? DEFAULT_EXTENSION_TAB_ORDER,
          label: slot.view.title,
          tooltip: slot.view.title,
          active: view === key,
          onClick: () => selectToolsSection(key),
          icon: (
            <ExtensionIcon
              extensionId={slot.extension.id}
              icon={slot.view.icon}
              className="size-3.5 shrink-0"
            />
          ),
        };
      }),
    ];
    return items.sort((a, b) => a.order - b.order);
  }, [extTabs, focusedSessionId, gitTooltip, isGit, projectId, view]);

  const iconOnly = compact || (panelWidth != null && panelWidth < tabs.length * 68);

  return (
    <nav
      className="flex h-8 shrink-0 items-stretch gap-0.5 overflow-hidden border-b border-border/60 px-1"
      aria-label="Tool sections"
    >
      {tabs.map((item) => (
        <WithTooltip key={item.id} label={item.tooltip} side="bottom">
          <button
            type="button"
            disabled={item.disabled}
            aria-pressed={item.active}
            aria-label={item.label}
            className={cn(
              "relative flex h-full min-w-0 items-center justify-center gap-1.5 px-2 text-[12px] font-medium transition-colors",
              item.active
                ? "text-foreground"
                : "text-muted-foreground hover:text-foreground",
              item.disabled && "opacity-40"
            )}
            onClick={item.onClick}
          >
            {item.icon}
            {!iconOnly ? <span className="min-w-0 truncate">{item.label}</span> : null}
            {item.active ? (
              <motion.span
                layoutId="tool-panel-tab-indicator"
                transition={MOTION_SPRING_PILL}
                className="absolute inset-x-1.5 bottom-0 h-[2px] rounded-full bg-primary"
                aria-hidden
              />
            ) : null}
          </button>
        </WithTooltip>
      ))}
    </nav>
  );
}
