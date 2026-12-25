import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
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

/**
 * Flat underline section tabs inside the right tools panel. Every name shows
 * when they all fit, and they all drop to icons when they don't: never cut.
 */
export function ToolPanelTabs() {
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
      className="relative flex h-8 shrink-0 items-stretch gap-0.5 overflow-hidden border-b border-border/60 px-1"
      aria-label="Tool sections"
    >
      <div ref={namesRef} aria-hidden className="pointer-events-none invisible absolute left-0 flex gap-0.5 px-1">
        {tabs.map((item) => (
          <span key={item.id} className="flex items-center gap-1.5 whitespace-nowrap px-2 text-[12px] font-medium">
            <span className="size-3.5" />
            {item.label}
          </span>
        ))}
      </div>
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
            {!iconOnly ? <span className="whitespace-nowrap">{item.label}</span> : null}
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
