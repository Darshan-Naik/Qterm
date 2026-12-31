import { useState } from "react";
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
  CancelOrchestrator,
  DeleteOrchestrator,
  PauseOrchestrator,
  ResumeOrchestrator,
  SetOrchestratorApprovalMode,
  SetOrchestratorArchived,
  SetOrchestratorMemberState,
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
import { isWorkingState } from "@/lib/workingStates";
import { focusSession } from "@/lib/sessions";
import { NAV_ROW_FOCUS } from "@/lib/navRows";
import { cn } from "@/lib/utils";
import { vtKey } from "@/lib/viewTransition";
import { glideSidebar } from "@/features/sidebar/glideSidebar";
import { useBots } from "@/queries";
import { useUI } from "@/store/ui";
import { adapterLabel, type AgentCLIOption } from "./adapterLabels";
import type { OrchestratorRoleOpt } from "./OrchestratorEditorDialog";
import { OrchestratorGateBar } from "./OrchestratorGateBar";
import { openOrchestratorView } from "./openOrchestratorView";
import { openHoldOrchestratorGate } from "./OrchestratorDialogs";
import { refreshOrchestrators, orchestratorEnded, type OrchestratorItem, type OrchestratorMember } from "./useOrchestrators";

type PaneAnim = Record<string, string | undefined>;

const reportErr = (fallback: string) => (e: unknown) => {
  toast.error(String((e as { message?: string })?.message || e || fallback));
};

function memberStatusTone(state: string | undefined, anim: string): string {
  if (state === "dismissed") return "bg-muted-foreground/35";
  if (state === "blocked") return "bg-status-waiting/80";
  if (state === "done" || anim === "task_complete") return "bg-status-success/80";
  if (state === "waiting" || anim === "action_required") return "bg-status-waiting/80";
  if (isWorkingState(anim)) {
    return "bg-status-running/80";
  }
  return "bg-muted-foreground/45";
}

function memberStatusLabel(state: string | undefined, anim: string): string {
  if (state === "dismissed") return "Dismissed";
  if (state === "blocked") return "Blocked";
  if (state === "done" || anim === "task_complete") return "Done";
  if (state === "waiting" || anim === "action_required") return "Needs you";
  if (isWorkingState(anim)) {
    return "Working";
  }
  return state === "active" ? "Ready" : state || "Ready";
}

function orchestratorPulseKey(orchestrator: OrchestratorItem, animations: PaneAnim): string {
  if (orchestrator.status === "paused") return "Paused|bg-muted-foreground/50";
  if (orchestrator.status === "awaiting-approval" || orchestrator.openGate) return "Gate|bg-status-waiting/80";
  if (orchestrator.status === "done" || orchestrator.status === "archived" || orchestrator.status === "cancelled") {
    const label =
      orchestrator.status === "archived" ? "Archived" : orchestrator.status === "cancelled" ? "Cancelled" : "Done";
    return `${label}|bg-muted-foreground/40`;
  }
  let needs = false;
  let working = false;
  let done = 0;
  let live = 0;
  for (const m of orchestrator.members) {
    if (m.state === "dismissed") continue;
    live += 1;
    const anim = animations[m.sessionId] || "none";
    const label = memberStatusLabel(m.state, anim);
    if (label === "Needs you" || label === "Blocked") needs = true;
    else if (label === "Working") working = true;
    else if (label === "Done") done += 1;
  }
  if (needs) return "Needs you|bg-status-waiting/80";
  if (working) return "Working|bg-status-running/80";
  if (live > 0 && done === live) return "Done|bg-status-success/80";
  return "Ready|bg-muted-foreground/45";
}

function roleDisplay(member: OrchestratorMember, roles: OrchestratorRoleOpt[]): string {
  if (member.role === "lead") return "Lead";
  const hit = roles.find((r) => r.id === member.roleId || r.name === member.role);
  if (hit?.label) return hit.label;
  if (member.role && member.role !== "member") {
    return member.role.charAt(0).toUpperCase() + member.role.slice(1);
  }
  return "Member";
}

function OrchestratorMemberItem({
  orchestratorId,
  member,
  roles,
  clis,
  kept,
}: {
  orchestratorId: string;
  member: OrchestratorMember;
  roles: OrchestratorRoleOpt[];
  clis: AgentCLIOption[];
  kept?: boolean;
}) {
  const focused = useUI((s) => s.focusedSessionId === member.sessionId);
  const anim = useUI((s) => s.paneAnimations[member.sessionId] || "none");
  const isLead = member.role === "lead";
  const seat = roleDisplay(member, roles);
  const label = member.name || seat;
  const status = memberStatusLabel(member.state, anim);
  const adapter = member.adapterId ? adapterLabel(clis, member.adapterId) : "";
  const meta = adapter ? `${seat} · ${adapter}` : seat;

  return (
    <div
      data-session-row={member.sessionId}
      className={cn(
        "group/member relative flex min-w-0 items-center gap-2 rounded-md px-2 py-1 text-xs transition-colors",
        focused
          ? "bg-primary/10 font-medium text-foreground"
          : "text-muted-foreground hover:bg-hover hover:text-foreground"
      )}
    >
      <span
        className={cn("size-1.5 shrink-0 rounded-full", memberStatusTone(member.state, anim))}
        title={status}
      />
      <button
        type="button"
        role="button"
        data-nav-row=""
        title={`${label} (${meta})`}
        className={cn("flex min-w-0 flex-1 items-baseline gap-1.5 text-left", NAV_ROW_FOCUS)}
        onClick={() => void focusSession(member.sessionId)}
      >
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <span className="max-w-[42%] shrink truncate text-meta font-normal opacity-65">
          {seat}
        </span>
      </button>
      {!kept && !isLead && member.state !== "dismissed" ? (
        <button
          type="button"
          className="shrink-0 text-micro opacity-0 transition-opacity focus-visible:opacity-100 group-focus-within/member:opacity-100 group-hover/member:opacity-100 hover:text-foreground"
          onClick={(e) => {
            e.stopPropagation();
            void SetOrchestratorMemberState(orchestratorId, member.sessionId, "dismissed")
              .then(() => refreshOrchestrators())
              .catch(reportErr("Could not dismiss member"));
          }}
        >
          Dismiss
        </button>
      ) : null}
    </div>
  );
}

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
  const pulseRaw = useUI((s) => orchestratorPulseKey(orchestrator, s.paneAnimations));
  const leadFocused = useUI(
    (s) => Boolean(orchestrator.leadSessionId && s.focusedSessionId === orchestrator.leadSessionId)
  );
  const [pulseLabel, pulseTone] = pulseRaw.split("|");

  // Released members keep their chat for the orchestrator view, not the sidebar.
  const lead = orchestrator.members.find((m) => m.role === "lead");
  const others = orchestrator.members.filter((m) => m.role !== "lead" && m.state !== "dismissed");
  const ordered = [lead, ...others].filter((m): m is OrchestratorMember => Boolean(m));
  const gated = orchestrator.approvalMode === "gated";
  const paused = orchestrator.status === "paused";
  const active = !orchestratorEnded(orchestrator.status) && orchestrator.status !== "archived";

  const onCancel = async () => {
    const ok = await confirm({
      title: `Cancel orchestrator "${orchestrator.title}"?`,
      description: "Every member stops and is released.",
      confirmLabel: "Cancel orchestrator",
      destructive: true,
    });
    if (!ok) return;
    void CancelOrchestrator(orchestrator.id)
      .then(() => refreshOrchestrators())
      .catch(reportErr("Could not cancel orchestrator"));
  };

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
              "group/orchestrator flex h-8 min-w-0 items-center gap-1 rounded-md px-1.5 transition-colors",
              leadFocused
                ? "bg-primary/10 font-medium text-foreground"
                : "text-foreground/80 hover:bg-hover hover:text-foreground"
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
                {ordered.length}
              </span>
              <span
                className={cn("size-1.5 shrink-0 rounded-full", pulseTone)}
                title={pulseLabel}
              />
            </button>
            <WithTooltip label="Open orchestrator view">
              <button
                type="button"
                aria-label={`Open orchestrator view for ${orchestrator.title}`}
                className="focus-ring flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground opacity-65 transition-[opacity,color,background-color] hover:bg-hover hover:text-foreground focus-visible:opacity-100 group-hover/orchestrator:opacity-100"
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
                  className="focus-ring flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground opacity-0 transition-[opacity,color,background-color] hover:bg-hover hover:text-foreground focus-visible:opacity-100 group-hover/orchestrator:opacity-100"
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
                    void (paused ? ResumeOrchestrator(orchestrator.id) : PauseOrchestrator(orchestrator.id))
                      .then(() => refreshOrchestrators())
                      .catch(reportErr(paused ? "Could not resume orchestrator" : "Could not pause orchestrator"))
                  }
                >
                  {paused ? <Play className="size-3.5 opacity-75" /> : <Pause className="size-3.5 opacity-75" />}
                  {paused ? "Resume orchestrator" : "Pause orchestrator"}
                </ContextMenuItem>
              ) : null}
              {active ? (
                <ContextMenuItem
                  onClick={() =>
                    void SetOrchestratorApprovalMode(orchestrator.id, gated ? "autonomous" : "gated")
                      .then(() => refreshOrchestrators())
                      .catch(reportErr("Could not change approval mode"))
                  }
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
                <ContextMenuItem onClick={() => void onCancel()}>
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

      {expanded && ordered.length > 0 ? (
        <div className="ml-3.5 mt-0.5 min-w-0 space-y-0.5 border-l border-sidebar-border/75 pl-2">
          {ordered.map((member) => (
            <OrchestratorMemberItem
              key={member.sessionId}
              orchestratorId={orchestrator.id}
              member={member}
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
