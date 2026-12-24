import { Archive, CalendarClock, CircleStop, Clock, Loader2, Pause, Pencil, Play, Trash2 } from "lucide-react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { cn } from "@/lib/utils";
import { automationTabId } from "@/lib/workspaceTabs";
import { useSidebarNow } from "@/features/sidebar/SidebarFilter";
import { useUI } from "@/store/ui";
import { automationActions } from "./automationActions";
import { editAutomation } from "./AutomationsHost";
import { formatNextRun, formatRunTimestamp, scheduleLabel } from "./format";
import { openAutomationDetail } from "./openAutomationDetail";
import type { Automation } from "./types";

/** One automation in the sidebar, under its project or the bot it runs in. */
export function AutomationRow({
  automation,
  color,
  className,
}: {
  automation: Automation;
  /** Its project's colour, or its bot's. */
  color?: string;
  className?: string;
}) {
  const now = useSidebarNow();
  const active = useUI((s) => s.focusedSessionId === automationTabId(automation.id));
  const status = automation.runs?.[0]?.status;
  const running = status === "running";
  const waiting = status === "waiting";
  const open = () => openAutomationDetail(automation.id, automation.projectId);
  const tail = running
    ? "running"
    : waiting
      ? "waiting"
      : automation.enabled
        ? formatNextRun(automation.nextRunAt, now)
        : "paused";
  const Icon = running ? Loader2 : automation.enabled ? Clock : Pause;

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <button
          type="button"
          onClick={open}
          title={`${automation.name} · ${scheduleLabel(automation.schedule)} · ${
            automation.enabled ? `next ${formatRunTimestamp(automation.nextRunAt, now)}` : "paused"
          }`}
          className={cn(
            "flex min-h-7 w-full items-center gap-2 rounded-md py-1 pr-3 text-left text-xs transition-colors",
            "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            active
              ? "bg-primary/10 font-medium text-foreground"
              : waiting
                ? "text-[color:var(--color-status-waiting)]"
                : "text-foreground/75 hover:text-foreground",
            !automation.enabled && !active && "opacity-65",
            className
          )}
        >
          <Icon
            className={cn("size-3 shrink-0 text-muted-foreground", running && "animate-spin")}
            style={{ color: running ? "var(--color-status-running)" : color }}
          />
          <span className="min-w-0 flex-1 truncate leading-tight">{automation.name}</span>
          <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">{tail}</span>
        </button>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-48">
        <ContextMenuItem onClick={open}>
          <CalendarClock className="size-3.5 opacity-70" />
          Open
        </ContextMenuItem>
        {running || waiting ? (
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
