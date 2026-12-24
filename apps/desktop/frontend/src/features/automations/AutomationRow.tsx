import type { ReactNode } from "react";
import { Archive, CalendarClock, CircleStop, Clock, Loader2, Pause, Pencil, Play, Trash2 } from "lucide-react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { WithTooltip } from "@/components/ui/tooltip";
import { useSidebarNow } from "@/features/sidebar/SidebarFilter";
import { cn } from "@/lib/utils";
import { vtKey } from "@/lib/viewTransition";
import { automationTabId } from "@/lib/workspaceTabs";
import { useUI } from "@/store/ui";
import { automationActions } from "./automationActions";
import { automationState, type AutomationState } from "./automationRows";
import { editAutomation } from "./AutomationsHost";
import { formatNextRun, formatRunTimestamp, scheduleLabel } from "./format";
import { openAutomationDetail } from "./openAutomationDetail";
import type { Automation } from "./types";

const ICONS: Record<AutomationState, typeof Clock> = {
  running: Loader2,
  waiting: Clock,
  scheduled: Clock,
  paused: Pause,
};

/** One automation in the sidebar, under its project or the bot it runs in. */
export function AutomationRow({
  automation,
  color,
  className,
  children,
}: {
  automation: Automation;
  /** Its project's colour, or its bot's. */
  color?: string;
  className?: string;
  /** Under the name: its project, in a list that spans several. */
  children?: ReactNode;
}) {
  const now = useSidebarNow();
  const active = useUI((s) => s.focusedSessionId === automationTabId(automation.id));
  const state = automationState(automation);
  const inRun = state === "running" || state === "waiting";
  const Icon = ICONS[state];
  const open = () => openAutomationDetail(automation.id, automation.projectId);

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div className="group/auto relative min-w-0" {...vtKey(`automation-${automation.id}`)}>
          <button
            type="button"
            onClick={open}
            title={`${automation.name} · ${scheduleLabel(automation.schedule)} · ${
              automation.enabled ? `next ${formatRunTimestamp(automation.nextRunAt, now)}` : "paused"
            }`}
            className={cn(
              "flex min-h-7 w-full min-w-0 items-center gap-2 rounded-md px-3 py-1 text-left text-xs transition-colors",
              "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              active
                ? "bg-primary/10 font-medium text-foreground"
                : state === "waiting"
                  ? "text-[color:var(--color-status-waiting)]"
                  : "text-foreground/75 hover:text-foreground",
              state === "paused" && !active && "opacity-65",
              className
            )}
          >
            <Icon
              aria-hidden
              className={cn("size-3 shrink-0 text-muted-foreground", state === "running" && "animate-spin")}
              style={{ color: state === "running" ? "var(--color-status-running)" : color }}
            />
            <span className="flex min-w-0 flex-1 flex-col leading-tight">
              <span className="truncate">{automation.name}</span>
              {children}
            </span>
            <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground transition-opacity delay-150 duration-200 group-focus-within/auto:opacity-0 group-hover/auto:opacity-0">
              {state === "scheduled" ? formatNextRun(automation.nextRunAt, now) : state}
            </span>
          </button>
          <WithTooltip label="Archive">
            <button
              type="button"
              tabIndex={-1}
              aria-label="Archive automation"
              onClick={() => void automationActions.archive(automation)}
              className="pointer-events-none absolute right-3 top-1/2 flex size-5 -translate-y-1/2 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity delay-150 duration-200 hover:text-foreground group-focus-within/auto:pointer-events-auto group-focus-within/auto:opacity-100 group-hover/auto:pointer-events-auto group-hover/auto:opacity-100"
            >
              <Archive className="size-3" />
            </button>
          </WithTooltip>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-48">
        <ContextMenuItem onClick={open}>
          <CalendarClock className="size-3.5 opacity-70" />
          Open
        </ContextMenuItem>
        {inRun ? (
          <ContextMenuItem onClick={() => void automationActions.stop(automation)}>
            <CircleStop className="size-3.5 opacity-70" />
            Stop run
          </ContextMenuItem>
        ) : (
          <ContextMenuItem onClick={() => void automationActions.runNow(automation)}>
            <Play className="size-3.5 opacity-70" />
            Run now
          </ContextMenuItem>
        )}
        <ContextMenuItem onClick={() => void automationActions.togglePaused(automation)}>
          {automation.enabled ? <Pause className="size-3.5 opacity-70" /> : <Play className="size-3.5 opacity-70" />}
          {automation.enabled ? "Pause" : "Resume"}
        </ContextMenuItem>
        <ContextMenuItem onClick={() => editAutomation(automation)}>
          <Pencil className="size-3.5 opacity-70" />
          Edit…
        </ContextMenuItem>
        <ContextMenuItem onClick={() => void automationActions.archive(automation)}>
          <Archive className="size-3.5 opacity-70" />
          Archive
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem
          className="text-destructive focus:bg-destructive/10 focus:text-destructive"
          onClick={() => void automationActions.remove(automation)}
        >
          <Trash2 className="size-3.5 opacity-70" />
          Delete…
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
