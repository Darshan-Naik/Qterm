import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { Files, GitBranch, SquareStack } from "lucide-react";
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
import { resolveToolsProjectId, selectToolsSection } from "./toolsToggle";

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

/**
 * Flat underline section tabs inside the right tools panel. Every name shows
 * when they all fit, and they all drop to icons when they don't: never cut.
 */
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
        badge: gitChangeCount > 0 ? gitChangeCount : undefined,
        disabled: (!projectId || !isGit) && view !== "git",
      },
      {
        id: "session",
        order: APP_TAB_ORDER.session,
        label: "Session",
        tooltip: sessionId ? "Session inspector" : "Focus a session to inspect it",
        active: view === "session",
        onClick: () => selectToolsSection("session"),
        icon: <SquareStack className="size-3.5 shrink-0" />,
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
                className="size-3.5 shrink-0"
              />
            </ExtensionBoundary>
          ),
        };
      }),
    ];
    return items.sort((a, b) => a.order - b.order);
  }, [extTabs, sessionId, gitTooltip, gitChangeCount, isGit, projectId, view]);

  const navRef = useRef<HTMLElement>(null);
  const namesRef = useRef<HTMLDivElement>(null);
  const [iconOnly, setIconOnly] = useState(false);
  // Measured, since how much room the names need depends on which tabs
  // extensions add and what they are called.
  useLayoutEffect(() => {
    const nav = navRef.current;
    const names = namesRef.current;
    if (!nav || !names) return;
    const fit = () => setIconOnly(names.offsetWidth > nav.clientWidth);
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(nav);
    observer.observe(names);
    return () => observer.disconnect();
  }, []);

  return (
    <nav
      ref={navRef}
      role="tablist"
      className="relative flex h-[35px] shrink-0 items-stretch gap-0.5 overflow-hidden border-b border-border/60 px-1"
      aria-label="Tool sections"
    >
      <div ref={namesRef} aria-hidden className="pointer-events-none invisible absolute left-0 flex gap-0.5 px-1">
        {tabs.map((item) => (
          <span key={item.id} className="flex items-center gap-1.5 whitespace-nowrap px-2 text-xs font-medium">
            <span className="size-3.5" />
            {item.label}
            {item.badge ? <span className="text-micro tabular-nums">{item.badge}</span> : null}
          </span>
        ))}
      </div>
      {tabs.map((item) => (
        <WithTooltip key={item.id} label={item.tooltip} side="bottom">
          <button
            type="button"
            role="tab"
            disabled={item.disabled}
            aria-selected={item.active}
            aria-label={item.label}
            className={cn(
              "focus-ring-inset relative flex h-full min-w-0 items-center justify-center gap-1.5 rounded-sm px-2 text-xs font-medium transition-colors",
              item.active
                ? "text-foreground"
                : "text-muted-foreground hover:text-foreground",
              item.disabled && "opacity-40"
            )}
            onClick={item.onClick}
          >
            {item.icon}
            {!iconOnly ? <span className="whitespace-nowrap">{item.label}</span> : null}
            {item.badge ? (
              <span className="text-micro tabular-nums text-muted-foreground">{item.badge}</span>
            ) : null}
            {item.active ? (
              <motion.span
                layoutId="tool-panel-tab-indicator"
                transition={follow}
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
