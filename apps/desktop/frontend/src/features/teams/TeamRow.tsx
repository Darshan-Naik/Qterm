import { useState } from "react";
import {
  Archive,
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
  CancelTeam,
  DeleteTeam,
  PauseTeam,
  ResumeTeam,
  SetTeamApprovalMode,
  SetTeamArchived,
  SetTeamMemberState,
} from "../../../wailsjs/go/main/App";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { WithTooltip } from "@/components/ui/tooltip";
import { confirm } from "@/lib/confirm";
import { focusSession } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { scopeOf, transitionIn } from "@/lib/viewTransition";
import { useUI } from "@/store/ui";
import { adapterLabel, type AgentCLIOption } from "./adapterLabels";
import type { TeamRoleOpt } from "./TeamEditorDialog";
import { TeamGateBar } from "./TeamGateBar";
import { openTeamView } from "./openTeamView";
import { openHoldTeamGate } from "./TeamDialogs";
import { refreshTeams, teamEnded, type TeamItem, type TeamMember } from "./useTeams";

type PaneAnim = Record<string, string | undefined>;

const reportErr = (fallback: string) => (e: unknown) => {
  toast.error(String((e as { message?: string })?.message || e || fallback));
};

function memberStatusTone(state: string | undefined, anim: string): string {
  if (state === "dismissed") return "bg-muted-foreground/35";
  if (state === "blocked") return "bg-amber-500/80";
  if (state === "done" || anim === "task_complete") return "bg-emerald-500/80";
  if (state === "waiting" || anim === "action_required") return "bg-amber-500/80";
  if (anim === "thinking" || anim === "tool_use" || anim === "running" || anim === "editing") {
    return "bg-sky-500/80";
  }
  return "bg-muted-foreground/45";
}

function memberStatusLabel(state: string | undefined, anim: string): string {
  if (state === "dismissed") return "Dismissed";
  if (state === "blocked") return "At gate";
  if (state === "done" || anim === "task_complete") return "Done";
  if (state === "waiting" || anim === "action_required") return "Needs you";
  if (anim === "thinking" || anim === "tool_use" || anim === "running" || anim === "editing") {
    return "Working";
  }
  return state === "active" ? "Ready" : state || "Ready";
}

function teamPulseKey(team: TeamItem, animations: PaneAnim): string {
  if (team.status === "paused") return "Paused|bg-muted-foreground/50";
  if (team.status === "awaiting-approval" || team.openGate) return "Gate|bg-amber-500/80";
  if (team.status === "done" || team.status === "archived" || team.status === "cancelled") {
    const label =
      team.status === "archived" ? "Archived" : team.status === "cancelled" ? "Cancelled" : "Done";
    return `${label}|bg-muted-foreground/40`;
  }
  let needs = false;
  let working = false;
  let done = 0;
  let live = 0;
  for (const m of team.members) {
    if (m.state === "dismissed") continue;
    live += 1;
    const anim = animations[m.sessionId] || "none";
    const label = memberStatusLabel(m.state, anim);
    if (label === "Needs you" || label === "At gate") needs = true;
    else if (label === "Working") working = true;
    else if (label === "Done") done += 1;
  }
  if (needs) return "Needs you|bg-amber-500/80";
  if (working) return "Working|bg-sky-500/80";
  if (live > 0 && done === live) return "Done|bg-emerald-500/80";
  return "Ready|bg-muted-foreground/45";
}

function roleDisplay(member: TeamMember, roles: TeamRoleOpt[]): string {
  if (member.role === "lead") return "Lead";
  const hit = roles.find((r) => r.id === member.roleId || r.name === member.role);
  if (hit?.label) return hit.label;
  if (member.role && member.role !== "member") {
    return member.role.charAt(0).toUpperCase() + member.role.slice(1);
  }
  return "Member";
}

function TeamMemberItem({
  teamId,
  member,
  roles,
  clis,
}: {
  teamId: string;
  member: TeamMember;
  roles: TeamRoleOpt[];
  clis: AgentCLIOption[];
}) {
  const focused = useUI((s) => s.focusedSessionId === member.sessionId);
  const anim = useUI((s) => s.paneAnimations[member.sessionId] || "none");
  const isLead = member.role === "lead";
  const seat = roleDisplay(member, roles);
  const label = member.name || seat;
  const status = memberStatusLabel(member.state, anim);

  return (
    <div
      data-session-row={member.sessionId}
      className={cn(
        "group/member relative flex min-w-0 items-center gap-2 rounded-md px-2 py-1 text-[12.5px] transition-colors",
        focused
          ? "bg-sidebar-accent text-sidebar-foreground font-medium"
          : "text-muted-foreground hover:bg-sidebar-accent/45 hover:text-sidebar-foreground"
      )}
    >
      <span
        className={cn("size-1.5 shrink-0 rounded-full", memberStatusTone(member.state, anim))}
        title={status}
      />
      <button
        type="button"
        role="button"
        className="flex min-w-0 flex-1 items-baseline gap-1.5 truncate text-left"
        onClick={() => void focusSession(member.sessionId)}
      >
        <span className="truncate">{label}</span>
        <span className="shrink-0 text-[10.5px] font-normal opacity-65">
          {seat}
          {member.adapterId ? ` · ${adapterLabel(clis, member.adapterId)}` : ""}
        </span>
      </button>
      {!isLead && member.state !== "dismissed" ? (
        <button
          type="button"
          className="shrink-0 text-[10px] opacity-0 transition-opacity focus-visible:opacity-100 group-focus-within/member:opacity-100 group-hover/member:opacity-100 hover:text-foreground"
          onClick={(e) => {
            e.stopPropagation();
            void SetTeamMemberState(teamId, member.sessionId, "dismissed")
              .then(() => refreshTeams())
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
 * Orchestrated team session rendered inside its project's session list.
 * Groups the lead and specialist member sessions in one collapsible branch.
 */
export function TeamRow({
  team,
  accent,
  roles,
  clis,
  defaultExpanded = true,
}: {
  team: TeamItem;
  accent?: string;
  roles: TeamRoleOpt[];
  clis: AgentCLIOption[];
  defaultExpanded?: boolean;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const pulseRaw = useUI((s) => teamPulseKey(team, s.paneAnimations));
  const leadFocused = useUI(
    (s) => Boolean(team.leadSessionId && s.focusedSessionId === team.leadSessionId)
  );
  const [pulseLabel, pulseTone] = pulseRaw.split("|");

  // Released members keep their chat for the team view, not the sidebar.
  const lead = team.members.find((m) => m.role === "lead");
  const others = team.members.filter((m) => m.role !== "lead" && m.state !== "dismissed");
  const ordered = [lead, ...others].filter((m): m is TeamMember => Boolean(m));
  const gated = team.approvalMode === "gated";
  const paused = team.status === "paused";
  const active = !teamEnded(team.status) && team.status !== "archived";

  const onCancel = async () => {
    const ok = await confirm({
      title: `Cancel team "${team.title}"?`,
      description: "Every member stops and is released.",
      confirmLabel: "Cancel team",
      destructive: true,
    });
    if (!ok) return;
    void CancelTeam(team.id)
      .then(() => refreshTeams())
      .catch(reportErr("Could not cancel team"));
  };

  const onArchive = async () => {
    if (active) {
      const ok = await confirm({
        title: `Archive team "${team.title}"?`,
        description: "The team is still working. Archiving stops it.",
        confirmLabel: "Archive",
      });
      if (!ok) return;
    }
    void SetTeamArchived(team.id, true)
      .then(() => refreshTeams())
      .catch(reportErr("Could not archive team"));
  };

  const onRemove = async () => {
    const ok = await confirm({
      title: `Delete team "${team.title}"?`,
      description: "The team and its member sessions will be removed.",
      confirmLabel: "Delete team",
      destructive: true,
    });
    if (!ok) return;
    try {
      await DeleteTeam(team.id);
      await refreshTeams();
    } catch (e) {
      reportErr("Could not delete team")(e);
    }
  };

  return (
    <div className="mt-0.5 min-w-0">
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <div
            className={cn(
              "group/team flex h-8 min-w-0 items-center gap-1 rounded-md px-1.5 transition-colors",
              leadFocused
                ? "bg-sidebar-accent text-sidebar-foreground"
                : "text-sidebar-foreground hover:bg-sidebar-accent/45"
            )}
          >
            <button
              type="button"
              aria-label={expanded ? `Collapse ${team.title}` : `Expand ${team.title}`}
              aria-expanded={expanded}
              className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-sidebar-foreground"
              onClick={(e) => {
                e.stopPropagation();
                const scope = scopeOf(e.currentTarget);
                void transitionIn(scope, () => setExpanded((v) => !v));
              }}
            >
              <ChevronRight
                className={cn("size-3.5 transition-transform duration-150", expanded && "rotate-90")}
              />
            </button>
            <button
              type="button"
              className="flex min-w-0 flex-1 items-center gap-2 text-left text-[13px]"
              onClick={() => {
                if (team.leadSessionId) void focusSession(team.leadSessionId);
                else setExpanded((v) => !v);
              }}
            >
              <Network
                className="size-3.5 shrink-0"
                style={accent ? { color: accent } : undefined}
              />
              <span className="min-w-0 flex-1 truncate font-medium">{team.title}</span>
              <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                {ordered.length}
              </span>
              <span
                className={cn("size-1.5 shrink-0 rounded-full", pulseTone)}
                title={pulseLabel}
              />
            </button>
            <WithTooltip label="Open team view">
              <button
                type="button"
                aria-label={`Open team view for ${team.title}`}
                className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground opacity-65 transition-[opacity,color,background-color] hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:opacity-100 group-hover/team:opacity-100"
                onClick={(e) => {
                  e.stopPropagation();
                  openTeamView(team.id, team.projectId || "");
                }}
              >
                <Workflow className="size-3.5" />
              </button>
            </WithTooltip>
            <WithTooltip label="Archive">
              <button
                type="button"
                aria-label={`Archive ${team.title}`}
                className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground opacity-0 transition-[opacity,color,background-color] hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:opacity-100 group-hover/team:opacity-100"
                onClick={(e) => {
                  e.stopPropagation();
                  void onArchive();
                }}
              >
                <Archive className="size-3" />
              </button>
            </WithTooltip>
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent className="min-w-[13rem]">
          <ContextMenuItem onClick={() => openTeamView(team.id, team.projectId || "")}>
            <Workflow className="size-3.5 opacity-75" />
            Open team view
          </ContextMenuItem>
          {team.leadSessionId ? (
            <ContextMenuItem onClick={() => void focusSession(team.leadSessionId!)}>
              <MessageSquare className="size-3.5 opacity-70" />
              Open lead session
            </ContextMenuItem>
          ) : null}
          {active ? (
            <ContextMenuItem
              onClick={() =>
                void (paused ? ResumeTeam(team.id) : PauseTeam(team.id))
                  .then(() => refreshTeams())
                  .catch(reportErr(paused ? "Could not resume team" : "Could not pause team"))
              }
            >
              {paused ? <Play className="size-3.5 opacity-75" /> : <Pause className="size-3.5 opacity-75" />}
              {paused ? "Resume team" : "Pause team"}
            </ContextMenuItem>
          ) : null}
          {active ? (
            <ContextMenuItem
              onClick={() =>
                void SetTeamApprovalMode(team.id, gated ? "autonomous" : "gated")
                  .then(() => refreshTeams())
                  .catch(reportErr("Could not change approval mode"))
              }
            >
              <ShieldCheck className="size-3.5 opacity-75" />
              {gated ? "Switch to autonomous" : "Switch to gated"}
            </ContextMenuItem>
          ) : null}
          {active && !team.openGate && team.leadSessionId ? (
            <ContextMenuItem
              onClick={() => openHoldTeamGate(team.id, team.title, team.leadSessionId!)}
            >
              <Hand className="size-3.5 opacity-70" />
              Hold approval gate…
            </ContextMenuItem>
          ) : null}
          <ContextMenuSeparator />
          {active ? (
            <ContextMenuItem onClick={() => void onCancel()}>
              <CircleStop className="size-3.5 opacity-75" />
              Cancel team
            </ContextMenuItem>
          ) : null}
          <ContextMenuItem onClick={() => void onArchive()}>
            <Archive className="size-3.5 opacity-75" />
            Archive team
          </ContextMenuItem>
          <ContextMenuItem
            className="text-destructive focus:bg-destructive/10 focus:text-destructive"
            onClick={() => void onRemove()}
          >
            <Trash2 className="size-3.5 opacity-75" />
            Delete team
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>

      {team.openGate ? (
        <div className="ml-4 mt-1 min-w-0 pr-1">
          <TeamGateBar
            gate={team.openGate}
            memberLabel={
              team.members.find((m) => m.sessionId === team.openGate?.sessionId)?.name || undefined
            }
            onResolved={() => void refreshTeams()}
          />
        </div>
      ) : null}

      {expanded && ordered.length > 0 ? (
        <div className="ml-3.5 mt-0.5 min-w-0 space-y-0.5 border-l border-sidebar-border/75 pl-2">
          {ordered.map((member) => (
            <TeamMemberItem
              key={member.sessionId}
              teamId={team.id}
              member={member}
              roles={roles}
              clis={clis}
            />
          ))}
        </div>
      ) : null}

    </div>
  );
}
