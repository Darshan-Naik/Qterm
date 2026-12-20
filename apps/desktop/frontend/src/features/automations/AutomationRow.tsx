import { Archive, CalendarClock, Clock, Loader2, Pause, Play, Square, Trash2 } from "lucide-react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { automationTabId } from "@/lib/workspaceTabs";
import { useUI } from "@/store/ui";
import {
  archiveAutomation,
  requestDeleteAutomation,
  runAutomationNow,
  setAutomationEnabled,
  stopAutomationRun,
} from "./automationActions";
import { scheduleLabel } from "./format";
import { openAutomationDetail } from "./openAutomationDetail";
import { automationRowHint, automationRowState } from "./sidebarAutomations";
import type { Automation } from "./types";

/**
 * One automation in its project's sidebar block, beside the orchestrator rows. Opens
 * the automation's tab; what can be done to it is on its right-click menu.
 */
export function AutomationRow({
  automation,
  accent,
  now,
}: {
  automation: Automation;
  accent?: string;
  /** The sidebar's shared clock, so "in 18m" keeps moving. */
  now: number;
}) {
  const active = useUI((s) => s.focusedSessionId === automationTabId(automation.id));
  const state = automationRowState(automation);
  const hint = automationRowHint(automation, now);
  const busy = state === "running" || state === "waiting";
  const open = () => openAutomationDetail(automation.id, automation.projectId);
  const Icon = state === "paused" ? Pause : Clock;

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          className={cn(
            "group/auto mt-0.5 flex h-8 min-w-0 items-center gap-1 rounded-md px-1.5 transition-colors",
            active
              ? "bg-sidebar-accent text-sidebar-foreground"
              : "text-sidebar-foreground hover:bg-sidebar-accent/45",
            state === "paused" && !active && "opacity-65"
          )}
        >
          <button
            type="button"
            className="flex min-w-0 flex-1 items-center gap-1 text-left text-[13px]"
            title={`${automation.name} · ${scheduleLabel(automation.schedule)}`}
            onClick={open}
          >
            <span className="flex size-5 shrink-0 items-center justify-center">
              {state === "running" ? (
                <Loader2 className="size-3.5 animate-spin text-sky-500" />
              ) : (
                <Icon className="size-3.5 text-muted-foreground" style={accent ? { color: accent } : undefined} />
              )}
            </span>
            <span className="min-w-0 flex-1 truncate">{automation.name}</span>
            <span
              className={cn(
                "shrink-0 text-[11px] tabular-nums",
                state === "waiting" ? "text-amber-500" : "text-muted-foreground"
              )}
            >
              {hint}
            </span>
          </button>
          <WithTooltip label="Archive">
            <button
              type="button"
              aria-label={`Archive ${automation.name}`}
              className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground opacity-0 transition-[opacity,color,background-color] hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:opacity-100 group-hover/auto:opacity-100"
              onClick={(e) => {
                e.stopPropagation();
                archiveAutomation(automation);
              }}
            >
              <Archive className="size-3" />
            </button>
          </WithTooltip>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-[13rem]">
        <ContextMenuItem onClick={open}>
          <CalendarClock className="size-3.5 opacity-75" />
          Open
        </ContextMenuItem>
        {state === "running" ? (
          <ContextMenuItem onClick={() => stopAutomationRun(automation)}>
            <Square className="size-3.5 opacity-75" />
            Stop run
          </ContextMenuItem>
        ) : (
          <ContextMenuItem disabled={busy} onClick={() => runAutomationNow(automation)}>
            <Play className="size-3.5 opacity-75" />
            Run now
          </ContextMenuItem>
        )}
        <ContextMenuItem onClick={() => setAutomationEnabled(automation, !automation.enabled)}>
          {automation.enabled ? (
            <Pause className="size-3.5 opacity-75" />
          ) : (
            <Play className="size-3.5 opacity-75" />
          )}
          {automation.enabled ? "Pause" : "Resume"}
        </ContextMenuItem>
        <ContextMenuItem onClick={() => archiveAutomation(automation)}>
          <Archive className="size-3.5 opacity-75" />
          Archive
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem
          className="text-destructive focus:bg-destructive/10 focus:text-destructive"
          onClick={() => void requestDeleteAutomation(automation)}
        >
          <Trash2 className="size-3.5 opacity-75" />
          Delete…
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
