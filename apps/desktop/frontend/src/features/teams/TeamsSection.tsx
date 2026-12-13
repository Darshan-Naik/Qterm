import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Workflow } from "lucide-react";
import { toast } from "sonner";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import {
  DeleteTeam,
  ListAgentCLIs,
  ListTeamRoles,
  ListTeams,
  PauseTeam,
  ResumeTeam,
  SetTeamApprovalMode,
  SetTeamMemberState,
} from "../../../wailsjs/go/main/App";
import { confirm } from "@/lib/confirm";
import { focusSession } from "@/lib/sessions";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import {
  SIDEBAR_PROJECTS_STICKY_H,
  SIDEBAR_STICKY_SEAL,
} from "@/features/sidebar/sidebarLayout";
import { adapterLabel, installedAdapters, type AgentCLIOption } from "./adapterLabels";
import { TeamCanvasModal } from "./TeamCanvasModal";
import { TeamEditorDialog, type TeamRoleOpt } from "./TeamEditorDialog";
import { TeamGateBar } from "./TeamGateBar";
import { TeamGateRequestDialog } from "./TeamGateRequestDialog";
import { useReportSidebarHit, useSidebarQuery } from "@/features/sidebar/SidebarFilter";
import { textMatchesQuery } from "@/features/sidebar/sidebarQuery";

type TeamMember = {
  teamId: string;
  sessionId: string;
  role: string;
  roleId?: string;
  name?: string;
  adapterId?: string;
  state?: string;
};

type OpenGate = {
  id: string;
  checkpoint: string;
  summary: string;
  sessionId?: string;
};

type TeamRow = {
  id: string;
  title: string;
  projectId?: string;
  leadSessionId?: string;
  status: string;
  approvalMode?: string;
  members: TeamMember[];
  openGate?: OpenGate | null;
};

type PaneAnim = Record<string, string | undefined>;

const reportErr = (fallback: string) => (e: unknown) => {
  toast.error(String((e as { message?: string })?.message || e || fallback));
};

function memberStatusTone(state: string | undefined, anim: string): string {
  if (state === "dismissed") return "bg-muted-foreground/35";
  if (state === "blocked") return "bg-amber-500/75";
  if (state === "done" || anim === "task_complete") return "bg-emerald-500/75";
  if (state === "waiting" || anim === "action_required") return "bg-amber-500/75";
  if (anim === "thinking" || anim === "tool_use" || anim === "running" || anim === "editing") {
    return "bg-sky-500/75";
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

function teamPulseKey(team: TeamRow, animations: PaneAnim): string {
  if (team.status === "paused") return "Paused|bg-muted-foreground/50";
  if (team.status === "awaiting-approval" || team.openGate) return "Gate|bg-amber-500/75";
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
  if (needs) return "Needs you|bg-amber-500/75";
  if (working) return "Working|bg-sky-500/75";
  if (live > 0 && done === live) return "Done|bg-emerald-500/75";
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

function TeamMemberRow({
  teamId,
  member,
  index,
  roles,
  clis,
  onChanged,
}: {
  teamId: string;
  member: TeamMember;
  index: number;
  roles: TeamRoleOpt[];
  clis: AgentCLIOption[];
  onChanged: () => void;
}) {
  const anim = useUI((s) => s.paneAnimations[member.sessionId] || "none");
  const isLead = member.role === "lead";
  const label = member.name || roleDisplay(member, roles);
  const status = memberStatusLabel(member.state, anim);
  const seat = roleDisplay(member, roles);

  return (
    <div className="group/member relative flex items-center gap-2 rounded-md px-1.5 py-1 text-[12.5px] text-muted-foreground hover:bg-sidebar-accent/35 hover:text-sidebar-foreground">
      {index > 0 ? (
        <span
          className="absolute -left-[9px] top-1/2 h-px w-2 bg-sidebar-border/80"
          aria-hidden
        />
      ) : null}
      <span
        className={cn("size-1.5 shrink-0 rounded-[2px]", memberStatusTone(member.state, anim))}
        title={status}
      />
      <button
        type="button"
        className="min-w-0 flex-1 truncate text-left"
        onClick={() => focusSession(member.sessionId)}
      >
        <span className="truncate">{label}</span>
        <span className="ml-1.5 text-[11px] opacity-70">
          {seat}
          {member.adapterId ? ` · ${adapterLabel(clis, member.adapterId)}` : ""}
        </span>
      </button>
      <span className="shrink-0 text-[10px] uppercase tracking-wide opacity-60">{status}</span>
      {!isLead && member.state !== "dismissed" ? (
        <button
          type="button"
          className="text-[10px] opacity-0 transition-opacity focus-visible:opacity-100 group-focus-within/member:opacity-100 group-hover/member:opacity-100 hover:text-foreground"
          onClick={() =>
            void SetTeamMemberState(teamId, member.sessionId, "dismissed")
              .then(onChanged)
              .catch(reportErr("Could not dismiss member"))
          }
        >
          Dismiss
        </button>
      ) : null}
    </div>
  );
}

function TeamRowItem({
  team,
  expanded,
  roles,
  clis,
  onToggle,
  onOpenCanvas,
  onRemove,
  onHoldGate,
  onChanged,
}: {
  team: TeamRow;
  expanded: boolean;
  roles: TeamRoleOpt[];
  clis: AgentCLIOption[];
  onToggle: () => void;
  onOpenCanvas: () => void;
  onRemove: () => void;
  onHoldGate: (askerSessionId: string) => void;
  onChanged: () => void;
}) {
  const pulseRaw = useUI((s) => teamPulseKey(team, s.paneAnimations));
  const [pulseLabel, pulseTone] = pulseRaw.split("|");
  const lead = team.members.find((m) => m.role === "lead");
  const others = team.members.filter((m) => m.role !== "lead");
  const ordered = [lead, ...others].filter((m): m is TeamMember => Boolean(m));
  const gated = team.approvalMode === "gated";

  return (
    <div className="rounded-lg">
      <div className="group flex items-center gap-1 rounded-lg px-1 hover:bg-sidebar-accent/35">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2 px-1.5 py-1.5 text-left text-[13px] text-sidebar-foreground"
          onClick={onToggle}
          aria-expanded={expanded}
        >
          <span
            className={cn("size-1.5 shrink-0 rounded-[2px]", pulseTone)}
            title={pulseLabel}
          />
          <span className="min-w-0 flex-1 truncate font-medium">{team.title}</span>
          <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
            {team.members.length}
          </span>
          {!expanded ? (
            <span className="shrink-0 text-[10px] uppercase tracking-wide text-muted-foreground/80">
              {pulseLabel}
            </span>
          ) : null}
        </button>
        <WithTooltip label="Open team canvas">
          <button
            type="button"
            aria-label={`Open team canvas for ${team.title}`}
            className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground opacity-65 transition-[opacity,color,background-color] hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:opacity-100 group-hover:opacity-100"
            onClick={(e) => {
              e.stopPropagation();
              onOpenCanvas();
            }}
          >
            <Workflow className="size-3.5" />
          </button>
        </WithTooltip>
        <button
          type="button"
          className="rounded px-1.5 py-0.5 text-[11px] text-muted-foreground opacity-0 transition-opacity focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100 hover:text-destructive"
          onClick={onRemove}
        >
          Remove
        </button>
      </div>
      {expanded ? (
        <div className="mb-1 ml-2 space-y-1 border-l border-border/60 pl-2">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-1.5 py-0.5 text-[10.5px] text-muted-foreground">
            <button
              type="button"
              className="hover:text-foreground"
              onClick={() =>
                void SetTeamApprovalMode(team.id, gated ? "autonomous" : "gated")
                  .then(onChanged)
                  .catch(reportErr("Could not update approval mode"))
              }
            >
              {gated ? "Gated" : "Autonomous"}
            </button>
            {team.status === "paused" ? (
              <button
                type="button"
                className="hover:text-foreground"
                onClick={() =>
                  void ResumeTeam(team.id)
                    .then(onChanged)
                    .catch(reportErr("Could not resume team"))
                }
              >
                Resume
              </button>
            ) : team.status === "active" || team.status === "awaiting-approval" ? (
              <button
                type="button"
                className="hover:text-foreground"
                onClick={() =>
                  void PauseTeam(team.id)
                    .then(onChanged)
                    .catch(reportErr("Could not pause team"))
                }
              >
                Pause
              </button>
            ) : null}
            {gated && !team.openGate ? (
              <button
                type="button"
                className="hover:text-foreground"
                onClick={() => {
                  const asker =
                    others.find((m) => m.state !== "dismissed")?.sessionId ||
                    lead?.sessionId ||
                    "";
                  onHoldGate(asker);
                }}
              >
                Hold gate
              </button>
            ) : null}
          </div>

          {team.openGate ? (
            <TeamGateBar
              gate={team.openGate}
              memberLabel={
                team.members.find((m) => m.sessionId === team.openGate?.sessionId)?.name ||
                undefined
              }
              onResolved={onChanged}
            />
          ) : null}

          <div className="relative space-y-0.5">
            {ordered.map((member, index) => (
              <TeamMemberRow
                key={member.sessionId}
                teamId={team.id}
                member={member}
                index={index}
                roles={roles}
                clis={clis}
                onChanged={onChanged}
              />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Multi-agent teams rail: roles, gates, pause, quiet status. */
export function TeamsSection() {
  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [clis, setClis] = useState<AgentCLIOption[]>([]);
  const [roles, setRoles] = useState<TeamRoleOpt[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [canvasTeamId, setCanvasTeamId] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [gateTarget, setGateTarget] = useState<{
    teamId: string;
    teamTitle: string;
    askerSessionId: string;
  } | null>(null);
  const adapters = useMemo(() => installedAdapters(clis), [clis]);

  const refresh = useCallback(() => {
    void ListTeams()
      .then((list) => setTeams(((list as TeamRow[]) || []).slice()))
      .catch(() => {});
    void ListAgentCLIs()
      .then((list) => setClis(((list as AgentCLIOption[]) || []).slice()))
      .catch(() => {});
    void ListTeamRoles()
      .then((list) => setRoles(((list as TeamRoleOpt[]) || []).slice()))
      .catch(() => {});
  }, []);

  useEffect(() => {
    refresh();
    const off = EventsOn("teams:changed", () => refresh());
    return () => off?.();
  }, [refresh]);

  const removeTeam = async (team: TeamRow) => {
    const ok = await confirm({
      title: `Remove team “${team.title}”?`,
      description: "Team coordination and member records will be removed.",
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!ok) return;
    try {
      await DeleteTeam(team.id);
      if (openId === team.id) setOpenId(null);
      refresh();
    } catch (e) {
      reportErr("Could not remove team")(e);
    }
  };

  const query = useSidebarQuery();
  const visibleTeams = query
    ? teams.filter(
        (team) =>
          textMatchesQuery(team.title, query) ||
          team.members.some(
            (member) => textMatchesQuery(member.name, query) || textMatchesQuery(member.role, query)
          )
      )
    : teams;
  useReportSidebarHit("teams", !query || visibleTeams.length > 0);
  const hideList = !!query && visibleTeams.length === 0;

  return (
    <div className={hideList ? undefined : "mt-1"}>
      {hideList ? null : (
        <>
          <div
            className={cn(
              "sticky top-0 z-20 -mx-3 flex items-center bg-sidebar px-3",
              SIDEBAR_PROJECTS_STICKY_H,
              SIDEBAR_STICKY_SEAL
            )}
          >
            <div className="flex min-w-0 flex-1 items-center gap-1 px-1">
              <div className="min-w-0 flex-1 px-1.5 text-[10px] font-medium uppercase tracking-[0.07em] text-muted-foreground/75">
                Teams
              </div>
              <WithTooltip label="New team">
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="New team"
                  className="size-6 shrink-0 text-muted-foreground/80 hover:text-foreground"
                  onClick={() => setEditorOpen(true)}
                >
                  <Plus className="size-3.5" />
                </Button>
              </WithTooltip>
            </div>
          </div>

          {teams.length === 0 ? (
            <button
              type="button"
              className="mt-0.5 flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] leading-snug text-muted-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-foreground"
              onClick={() => setEditorOpen(true)}
            >
              <Plus className="size-3.5 shrink-0 opacity-60" />
              <span>New team</span>
            </button>
          ) : (
            <div className="mt-0.5 space-y-1">
              {visibleTeams.map((team) => (
                <TeamRowItem
                  key={team.id}
                  team={team}
                  expanded={openId === team.id}
                  roles={roles}
                  clis={clis}
                  onToggle={() => setOpenId(openId === team.id ? null : team.id)}
                  onOpenCanvas={() => setCanvasTeamId(team.id)}
                  onRemove={() => void removeTeam(team)}
                  onHoldGate={(askerSessionId) =>
                    setGateTarget({ teamId: team.id, teamTitle: team.title, askerSessionId })
                  }
                  onChanged={refresh}
                />
              ))}
            </div>
          )}
        </>
      )}

      <TeamEditorDialog
        open={editorOpen}
        adapters={adapters}
        roles={roles}
        onClose={() => setEditorOpen(false)}
        onCreated={(id) => {
          if (id) setOpenId(id);
          refresh();
        }}
      />

      <TeamGateRequestDialog
        target={gateTarget}
        onClose={() => setGateTarget(null)}
        onCreated={refresh}
      />

      {canvasTeamId ? (() => {
        const activeTeam = teams.find((t) => t.id === canvasTeamId);
        return activeTeam ? (
          <TeamCanvasModal
            open
            team={activeTeam}
            roles={roles}
            clis={clis}
            onClose={() => setCanvasTeamId(null)}
          />
        ) : null;
      })() : null}
    </div>
  );
}
