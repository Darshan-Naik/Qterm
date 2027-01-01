import { useMemo, type ReactNode } from "react";
import { motion } from "motion/react";
import { Files, GitBranch, SquareStack, X } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { WithTooltip } from "@/components/ui/tooltip";
import { useBotSpace } from "@/hooks/useBotSpace";
import { botOfTab } from "@/lib/botSpace";
import { follow } from "@/lib/motion";
import { gitFolder } from "@/lib/checkout";
import { cn } from "@/lib/utils";
import { workingSessionId } from "@/lib/workingSession";
import { useGitSnapshot, useGitStatus } from "@/queries";
import { useUI } from "@/store/ui";
import {
  APP_TAB_ORDER,
  DEFAULT_EXTENSION_TAB_ORDER,
  ExtensionBoundary,
  ExtensionIcon,
  useExtensionSidebarViews,
} from "@/features/extensions";
import { resolveToolsProjectId, selectToolsSection, toggleToolsSidebar } from "./toolsToggle";

type OrderedTab = {
  id: string;
  order: number;
  label: string;
  tooltip: string;
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  badge?: number;
  disabled?: boolean;
};

/** The sections of the right tools panel, an icon each. Its name is in the tooltip. */
export function ToolPanelTabs() {
  const view = useUI((s) => s.sidebarView);
  const focusedTabId = useUI((s) => s.focusedSessionId);
  const focusedIsSession = useUI((s) => s.sessions.some((x) => x.id === s.focusedSessionId));
  const space = useBotSpace();
  const tabBot = useMemo(() => botOfTab(focusedTabId, space), [focusedTabId, space]);
  const sessionId = useUI(workingSessionId) || tabBot?.sessionId || null;
  const resolvedProjectId = useUI((s) => resolveToolsProjectId(s));
  // A bot's file or schedule belongs to the bot, not the active project.
  const projectId = tabBot && !focusedIsSession ? null : resolvedProjectId;
  const gitPath = useUI((s) => {
    if (!projectId) return "";
    return gitFolder(s, projectId, s.focusedSessionId);
  });
  const { data: gitData } = useGitStatus(gitPath || undefined);
  const isGit = !!(gitData as { isRepo?: boolean } | undefined)?.isRepo;
  const { data: gitSnapshot } = useGitSnapshot(gitPath || undefined, isGit);
  const gitChangeCount = isGit ? ((gitSnapshot as { files?: unknown[] } | undefined)?.files?.length ?? 0) : 0;
  const rightViews = useExtensionSidebarViews("right", isGit);

  const extTabs = useMemo(
    () => rightViews.filter((v) => v.placement === "tab"),
    [rightViews]
  );

  const gitTooltip = !projectId
    ? "Add a project to use Git"
    : !isGit
      ? "Current folder is not a Git repository"
      : gitChangeCount > 0
        ? `Git · ${gitChangeCount === 1 ? "1 change" : `${gitChangeCount} changes`}`
        : "Git";

  const tabs: OrderedTab[] = useMemo(() => {
    const items: OrderedTab[] = [
      {
        id: "files",
        order: APP_TAB_ORDER.files,
        label: "Files",
        tooltip: projectId ? "Files" : "Add a project to browse files",
        active: view === "files",
        onClick: () => selectToolsSection("files"),
        icon: <Files className="size-4 shrink-0" />,
        disabled: !projectId && view !== "files",
      },
      {
        id: "git",
        order: APP_TAB_ORDER.git,
        label: "Git",
        tooltip: gitTooltip,
        active: view === "git",
        onClick: () => selectToolsSection("git"),
        icon: <GitBranch className="size-4 shrink-0" />,
        badge: gitChangeCount > 0 ? gitChangeCount : undefined,
        disabled: (!projectId || !isGit) && view !== "git",
      },
      {
        id: "session",
        order: APP_TAB_ORDER.session,
        label: "Session",
        tooltip: sessionId ? "Session" : "Focus a session to inspect it",
        active: view === "session",
        onClick: () => selectToolsSection("session"),
        icon: <SquareStack className="size-4 shrink-0" />,
        disabled: !sessionId && view !== "session",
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
            <ExtensionBoundary extensionId={slot.extension.id} silent>
              <ExtensionIcon
                extensionId={slot.extension.id}
                icon={slot.view.icon}
                className="size-4 shrink-0"
              />
            </ExtensionBoundary>
          ),
        };
      }),
    ];
    return items.sort((a, b) => a.order - b.order);
  }, [extTabs, sessionId, gitTooltip, gitChangeCount, isGit, projectId, view]);

  return (
    <nav
      role="tablist"
      className="flex h-[35px] shrink-0 items-center gap-1 overflow-x-auto narrow:h-[var(--titlebar-height)] narrow:bg-titlebar border-b border-border/60 px-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      aria-label="Tool sections"
    >
      {tabs.map((item) => (
        <WithTooltip key={item.id} label={item.tooltip} side="bottom">
          <button
            type="button"
            role="tab"
            disabled={item.disabled}
            aria-selected={item.active}
            aria-label={item.badge ? `${item.label}, ${item.badge}` : item.label}
            className={cn(
              "focus-ring relative flex h-7 w-8 shrink-0 items-center justify-center rounded-md transition-colors narrow:h-10 narrow:w-auto narrow:gap-2 narrow:px-3",
              item.active ? "text-foreground" : "text-muted-foreground hover:bg-hover hover:text-foreground",
              item.disabled && "opacity-40"
            )}
            onClick={item.onClick}
          >
            {item.active ? (
              <motion.span
                layoutId="tool-panel-tab-indicator"
                transition={follow}
                className="absolute inset-0 rounded-md bg-accent"
                aria-hidden
              />
            ) : null}
            <span className="relative flex">
              {item.icon}
              {/* On its corner, clear of the drawing. */}
              {item.badge ? (
                <span className="absolute -right-2.5 -top-1.5 min-w-3.5 rounded-full bg-muted px-0.5 text-center text-tiny font-medium tabular-nums text-foreground">
                  {item.badge > 99 ? "99+" : item.badge}
                </span>
              ) : null}
            </span>
            {/* No tooltip under a finger. */}
            <span className="relative hidden text-sm narrow:inline">{item.label}</span>
          </button>
        </WithTooltip>
      ))}
      <IconButton
        label="Close tools"
        size="md"
        className="sticky right-0 ml-auto hidden bg-titlebar narrow:inline-flex"
        onClick={toggleToolsSidebar}
      >
        <X />
      </IconButton>
    </nav>
  );
}
