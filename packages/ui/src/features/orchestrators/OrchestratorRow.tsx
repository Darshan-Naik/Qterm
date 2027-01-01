import { useMemo, useState } from "react";
import {
  Archive,
  Bot,
  ChevronRight,
  CircleStop,
  Hand,
  MessageSquare,
  Network,
  Pause,
  Play,
  ShieldCheck,
  Trash2,
  Workflow,
} from "lucide-react";
import { toast } from "sonner";
import {
  DeleteOrchestrator,
  SetOrchestratorArchived,
} from "../../../wailsjs/go/main/App";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { WithTooltip } from "@/components/ui/tooltip";
import { botActions } from "@/features/bots/botActions";
import { GiveBackMenuItem } from "@/features/bots/GiveBackMenuItem";
import type { BotRowData } from "@/features/bots/types";
import { confirm } from "@/lib/confirm";
import { CHEVRON_TURN } from "@/lib/motion";
import { focusSession } from "@/lib/sessions";
import { NAV_ROW_FOCUS } from "@/lib/navRows";
import { cn } from "@/lib/utils";
import { useTransitionedList, vtKey } from "@/lib/viewTransition";
import { orchestratorTabId } from "@/lib/workspaceTabs";
import { glideSidebar } from "@/features/sidebar/glideSidebar";
import { useSidebarQuery } from "@/features/sidebar/SidebarFilter";
import { useBots } from "@/queries";
import { useUI } from "@/store/ui";
import type { AgentCLIOption } from "./adapterLabels";
import { STATUS_COLOR, teamTone } from "./memberStatus";
import { orchestratorActions } from "./orchestratorActions";
import type { OrchestratorRoleOpt } from "./OrchestratorEditorDialog";
import { OrchestratorGateBar } from "./OrchestratorGateBar";
import { openOrchestratorView } from "./openOrchestratorView";
import { openHoldOrchestratorGate } from "./OrchestratorDialogs";
import { OrchestratorMemberRow } from "./OrchestratorMemberRow";
import { teamOf, teamRows } from "./team";
import { refreshOrchestrators, orchestratorEnded, type OrchestratorItem } from "./useOrchestrators";

const reportErr = (fallback: string) => (e: unknown) => {
  toast.error(String((e as { message?: string })?.message || e || fallback));
};

const TONE_LABEL: Record<ReturnType<typeof teamTone>, string> = {
  waiting: "Needs you",
  failed: "Turn failed",
  working: "Working",
  done: "Done",
  idle: "Ready",
};
const STATUS_LABEL: Record<string, string> = {
  paused: "Paused",
  archived: "Archived",
  cancelled: "Cancelled",
  done: "Done",
};

/**
 * Orchestrated orchestrator session rendered inside its project's session list.
 * Groups the lead and specialist member sessions in one collapsible branch.
 */
export function OrchestratorRow({
  orchestrator,
  accent,
  roles,
  clis,
  defaultExpanded = true,
}: {
  orchestrator: OrchestratorItem;
  accent?: string;
  roles: OrchestratorRoleOpt[];
  clis: AgentCLIOption[];
  defaultExpanded?: boolean;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const toggle = () => glideSidebar(() => setExpanded((v) => !v));
  const { data: bots } = useBots();
  const kept = Boolean(orchestrator.keptBy);
  const keeper = orchestrator.keptBy
    ? (bots as BotRowData[] | undefined)?.find((b) => b.id === orchestrator.keptBy)
    : undefined;
  const front = useUI(
    (s) =>
      s.focusedSessionId === orchestratorTabId(orchestrator.id) ||
      Boolean(orchestrator.leadSessionId && s.focusedSessionId === orchestrator.leadSessionId)
  );

  // Released members keep their chat for the orchestrator view, not the sidebar.
  const leadId = orchestrator.leadSessionId;
  const team = useMemo(
    () => teamOf(orchestrator.members.filter((m) => m.role === "lead" || m.state !== "dismissed"), leadId),
    [orchestrator.members, leadId]
  );
  const tone = useUI((s) => teamTone(team, s));
  const nextRows = useMemo(() => teamRows(team, leadId), [team, leadId]);
  const searching = useSidebarQuery().length > 0;
  const rows = useTransitionedList(
    nextRows,
    nextRows.map((row) => `${row.member.sessionId}:${row.depth}`).join("|"),
    !searching
  );
  const gated = orchestrator.approvalMode === "gated";
  const paused = orchestrator.status === "paused";
  const active = !orchestratorEnded(orchestrator.status) && orchestrator.status !== "archived";
  const waiting = !paused && (orchestrator.status === "awaiting-approval" || Boolean(orchestrator.openGate));
  const pulse = waiting
    ? { label: "Waiting on your approval", color: STATUS_COLOR.waiting }
    : STATUS_LABEL[orchestrator.status]
      ? { label: STATUS_LABEL[orchestrator.status], color: STATUS_COLOR.idle }
      : { label: TONE_LABEL[tone], color: STATUS_COLOR[tone] };

  const onArchive = async () => {
    if (active) {
      const ok = await confirm({
        title: `Archive orchestrator "${orchestrator.title}"?`,
        description: "The orchestrator is still working. Archiving stops it.",
        confirmLabel: "Archive",
      });
      if (!ok) return;
    }
    void SetOrchestratorArchived(orchestrator.id, true)
      .then(() => refreshOrchestrators())
      .catch(reportErr("Could not archive orchestrator"));
  };

  const onRemove = async () => {
    const ok = await confirm({
      title: `Delete orchestrator "${orchestrator.title}"?`,
      description: "The orchestrator and its member sessions will be removed.",
      confirmLabel: "Delete orchestrator",
      destructive: true,
    });
    if (!ok) return;
    try {
      await DeleteOrchestrator(orchestrator.id);
      await refreshOrchestrators();
    } catch (e) {
      reportErr("Could not delete orchestrator")(e);
    }
  };

  return (
    <div className="mt-0.5 min-w-0">
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <div
            className={cn(
              // The chevron stands over the team's guide lines.
              "group/orchestrator flex h-8 min-w-0 items-center gap-1 rounded-md pl-[9px] pr-1.5 transition-colors",
              front
                ? "bg-primary/10 font-medium text-foreground"
                : waiting
                  ? "text-status-waiting hover:bg-hover"
                  : "text-foreground/80 hover:bg-hover hover:text-foreground",
              !active && !front && "opacity-65"
            )}
            {...vtKey(`team-${orchestrator.id}`)}
          >
            <button
              type="button"
              aria-label={expanded ? `Collapse ${orchestrator.title}` : `Expand ${orchestrator.title}`}
              title={expanded ? "Collapse team" : "Expand team"}
              aria-expanded={expanded}
              className="focus-ring flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-foreground"
              onClick={(e) => {
                e.stopPropagation();
                toggle();
              }}
            >
              <ChevronRight
                className={cn("size-3.5", CHEVRON_TURN, expanded && "rotate-90")}
              />
            </button>
            <button
              type="button"
              data-nav-row=""
              title={`${orchestrator.title} · ${pulse.label}`}
              className={cn("flex min-w-0 flex-1 items-center gap-2 text-left text-xs", NAV_ROW_FOCUS)}
              onClick={() => {
                if (orchestrator.leadSessionId) void focusSession(orchestrator.leadSessionId);
                else toggle();
              }}
            >
              <Network
                className="size-3.5 shrink-0"
                style={accent ? { color: accent } : undefined}
              />
              <span className="min-w-0 flex-1 truncate font-medium">{orchestrator.title}</span>
              <span className="shrink-0 text-meta tabular-nums text-muted-foreground">
                {rows.length}
              </span>
              <span
                className="size-1.5 shrink-0 rounded-full"
                style={{ background: pulse.color }}
              />
            </button>
            <WithTooltip label="Open orchestrator view">
              <button
                type="button"
                aria-label={`Open orchestrator view for ${orchestrator.title}`}
                className="focus-ring flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground opacity-65 transition-[opacity,color,background-color] hover:bg-hover hover:text-foreground focus-visible:opacity-100 group-hover/orchestrator:opacity-100 pointer-coarse:opacity-100"
                onClick={(e) => {
                  e.stopPropagation();
                  openOrchestratorView(orchestrator.id, orchestrator.projectId || "");
                }}
              >
                <Workflow className="size-3.5" />
              </button>
            </WithTooltip>
            {!kept ? (
              <WithTooltip label="Archive">
                <button
                  type="button"
                  aria-label={`Archive ${orchestrator.title}`}
                  className="focus-ring flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground opacity-0 transition-[opacity,color,background-color] hover:bg-hover hover:text-foreground focus-visible:opacity-100 group-hover/orchestrator:opacity-100 pointer-coarse:opacity-100"
                  onClick={(e) => {
                    e.stopPropagation();
                    void onArchive();
                  }}
                >
                  <Archive className="size-3" />
                </button>
              </WithTooltip>
            ) : null}
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent className="min-w-[13rem]">
          <ContextMenuItem onClick={() => openOrchestratorView(orchestrator.id, orchestrator.projectId || "")}>
            <Workflow className="size-3.5 opacity-75" />
            Open orchestrator view
          </ContextMenuItem>
          {orchestrator.leadSessionId ? (
            <ContextMenuItem onClick={() => void focusSession(orchestrator.leadSessionId!)}>
              <MessageSquare className="size-3.5 opacity-70" />
              Open lead session
            </ContextMenuItem>
          ) : null}
          {kept && orchestrator.leadSessionId ? (
            <>
              <ContextMenuSeparator />
              <ContextMenuItem onClick={() => void botActions.setRunAccess(orchestrator.leadSessionId!, false)}>
                <Bot className="size-3.5 opacity-75" />
                Take over from {keeper?.name || "bot"}
              </ContextMenuItem>
              {active ? (
                <ContextMenuItem
                  tone="danger"
                  onClick={() => void botActions.stopRun(orchestrator.leadSessionId!)}
                >
                  <CircleStop className="size-3.5 opacity-75" />
                  Stop
                </ContextMenuItem>
              ) : null}
            </>
          ) : (
            <>
              {active ? (
                <ContextMenuItem
                  onClick={() =>
                    void (paused ? orchestratorActions.resume(orchestrator) : orchestratorActions.pause(orchestrator))
                  }
                >
                  {paused ? <Play className="size-3.5 opacity-75" /> : <Pause className="size-3.5 opacity-75" />}
                  {paused ? "Resume orchestrator" : "Pause orchestrator"}
                </ContextMenuItem>
              ) : null}
              {active ? (
                <ContextMenuItem
                  onClick={() => void orchestratorActions.setGated(orchestrator, !gated)}
                >
                  <ShieldCheck className="size-3.5 opacity-75" />
                  {gated ? "Switch to autonomous" : "Switch to gated"}
                </ContextMenuItem>
              ) : null}
              {active && !orchestrator.openGate && orchestrator.leadSessionId ? (
                <ContextMenuItem
                  onClick={() => openHoldOrchestratorGate(orchestrator.id, orchestrator.title, orchestrator.leadSessionId!)}
                >
                  <Hand className="size-3.5 opacity-70" />
                  Hold approval gate
                </ContextMenuItem>
              ) : null}
              <GiveBackMenuItem sessionId={orchestrator.leadSessionId} />
              <ContextMenuSeparator />
              {active ? (
                <ContextMenuItem onClick={() => void orchestratorActions.cancel(orchestrator)}>
                  <CircleStop className="size-3.5 opacity-75" />
                  Cancel orchestrator
                </ContextMenuItem>
              ) : null}
              <ContextMenuItem onClick={() => void onArchive()}>
                <Archive className="size-3.5 opacity-75" />
                Archive orchestrator
              </ContextMenuItem>
              <ContextMenuItem
                tone="danger"
                onClick={() => void onRemove()}
              >
                <Trash2 className="size-3.5 opacity-75" />
                Delete orchestrator
              </ContextMenuItem>
            </>
          )}
        </ContextMenuContent>
      </ContextMenu>

      {orchestrator.openGate ? (
        <div className="ml-4 mt-1 min-w-0 pr-1" {...vtKey(`gate-${orchestrator.id}`)}>
          <OrchestratorGateBar
            key={orchestrator.openGate.id}
            gate={orchestrator.openGate}
            memberLabel={
              orchestrator.members.find((m) => m.sessionId === orchestrator.openGate?.sessionId)?.name || undefined
            }
            onResolved={() => void refreshOrchestrators()}
          />
        </div>
      ) : null}

      {expanded && rows.length > 0 ? (
        <div className="flex flex-col gap-1 py-0.5">
          {rows.map(({ member, depth, trail }) => (
            <OrchestratorMemberRow
              key={member.sessionId}
              orchestratorId={orchestrator.id}
              member={member}
              team={team}
              depth={depth}
              trail={trail}
              accent={accent}
              roles={roles}
              clis={clis}
              kept={kept}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
