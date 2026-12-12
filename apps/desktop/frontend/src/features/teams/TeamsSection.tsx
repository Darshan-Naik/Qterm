import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import {
  CreateTeam,
  DefaultAdapterID,
  DeleteTeam,
  ListAgentCLIs,
  ListTeamRoles,
  ListTeams,
  PauseTeam,
  RequestTeamGate,
  ResumeTeam,
  SetTeamApprovalMode,
  SetTeamMemberState,
} from "../../../wailsjs/go/main/App";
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
import { TeamGateBar } from "./TeamGateBar";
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

type RoleOpt = { id: string; name: string; label: string; enabled: boolean };

type PaneAnim = Record<string, string | undefined>;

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

function teamPulse(team: TeamRow, animations: PaneAnim): { label: string; tone: string } {
  if (team.status === "paused") {
    return { label: "Paused", tone: "bg-muted-foreground/50" };
  }
  if (team.status === "awaiting-approval" || team.openGate) {
    return { label: "Gate", tone: "bg-amber-500/75" };
  }
  if (team.status === "done" || team.status === "archived" || team.status === "cancelled") {
    return {
      label: team.status === "archived" ? "Archived" : team.status === "cancelled" ? "Cancelled" : "Done",
      tone: "bg-muted-foreground/40",
    };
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
  if (needs) return { label: "Needs you", tone: "bg-amber-500/75" };
  if (working) return { label: "Working", tone: "bg-sky-500/75" };
  if (live > 0 && done === live) return { label: "Done", tone: "bg-emerald-500/75" };
  return { label: "Ready", tone: "bg-muted-foreground/45" };
}

function roleDisplay(member: TeamMember, roles: RoleOpt[]): string {
  if (member.role === "lead") return "Lead";
  const hit = roles.find((r) => r.id === member.roleId || r.name === member.role);
  if (hit?.label) return hit.label;
  if (member.role && member.role !== "member") {
    return member.role.charAt(0).toUpperCase() + member.role.slice(1);
  }
  return "Member";
}

function pickAdapter(adapters: AgentCLIOption[], preferred: string, promptLabel: string): string {
  let chosen = preferred && adapters.some((a) => a.id === preferred) ? preferred : adapters[0]?.id || "";
  if (adapters.length <= 1) return chosen;
  const choices = adapters.map((a, i) => `${i + 1}) ${a.name || a.id}`).join("\n");
  const pick = window.prompt(`${promptLabel}\n${choices}\n\nEnter number`, "1");
  const idx = Math.max(1, Number(pick) || 1) - 1;
  return adapters[Math.min(idx, adapters.length - 1)]?.id || chosen;
}

function pickMemberRole(roles: RoleOpt[]): { role: string; roleId: string; name: string } | null {
  const hire = roles.filter((r) => r.name !== "lead" && r.enabled);
  if (hire.length === 0) return { role: "member", roleId: "", name: "" };
  if (hire.length === 1) {
    return { role: hire[0].name, roleId: hire[0].id, name: hire[0].label };
  }
  const choices = hire.map((r, i) => `${i + 1}) ${r.label}`).join("\n");
  const pick = window.prompt(`Member role:\n${choices}\n\nEnter number`, "1");
  const idx = Math.max(1, Number(pick) || 1) - 1;
  const role = hire[Math.min(idx, hire.length - 1)];
  return { role: role.name, roleId: role.id, name: role.label };
}

/** Multi-agent teams rail: roles, gates, pause, quiet status. */
export function TeamsSection() {
  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [clis, setClis] = useState<AgentCLIOption[]>([]);
  const [roles, setRoles] = useState<RoleOpt[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const animations = useUI((s) => s.paneAnimations);
  const adapters = useMemo(() => installedAdapters(clis), [clis]);

  const refresh = useCallback(() => {
    void ListTeams().then((list) => setTeams(((list as TeamRow[]) || []).slice()));
    void ListAgentCLIs().then((list) => setClis(((list as AgentCLIOption[]) || []).slice()));
    void ListTeamRoles().then((list) => setRoles(((list as RoleOpt[]) || []).slice()));
  }, []);

  useEffect(() => {
    refresh();
    const off = EventsOn("teams:changed", () => refresh());
    return () => off?.();
  }, [refresh]);

  const onCreate = async () => {
    const title = window.prompt("Team name");
    if (!title?.trim()) return;
    let preferred = "";
    try {
      preferred = (await DefaultAdapterID()) || "";
    } catch {
      preferred = "";
    }
    const leadAdapter = pickAdapter(adapters, preferred, "Lead agent:");
    const gated = window.prompt("Hold at approval gates? (y/n)", "n");
    const approvalMode =
      (gated || "n").trim().toLowerCase().startsWith("y") ? "gated" : "autonomous";
    const members: { role: string; roleId?: string; name: string; adapterId: string }[] = [];
    const add = window.prompt("Add a member? (y/n)", adapters.length > 1 ? "y" : "n");
    if ((add || "n").trim().toLowerCase().startsWith("y")) {
      const seat = pickMemberRole(roles);
      const others = adapters.filter((a) => a.id !== leadAdapter);
      const pool = others.length > 0 ? others : adapters;
      const memberAdapter = pickAdapter(pool, pool[0]?.id || "", "Member agent:");
      members.push({
        role: seat?.role || "member",
        roleId: seat?.roleId || "",
        name: seat?.name || "",
        adapterId: memberAdapter,
      });
    }
    const team = await CreateTeam({
      title: title.trim(),
      projectId: "",
      approvalMode,
      lead: { role: "lead", name: "", adapterId: leadAdapter || "" },
      members,
    });
    if (team?.leadSessionId) focusSession(team.leadSessionId);
    setOpenId(team?.id || null);
    refresh();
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
  if (query && visibleTeams.length === 0) return null;

  return (
    <div className="mt-1">
      <div
        className={cn(
          "sticky top-0 z-20 -mx-3 flex items-center bg-sidebar px-3",
          SIDEBAR_PROJECTS_STICKY_H,
          SIDEBAR_STICKY_SEAL
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-1 px-1">
          <div className="min-w-0 flex-1 px-1.5 text-[12px] leading-none text-muted-foreground">
            Teams
          </div>
          <WithTooltip label="New team">
            <Button
              size="icon"
              variant="ghost"
              className="size-7 shrink-0 text-muted-foreground opacity-75"
              onClick={() => void onCreate()}
            >
              <Plus className="size-4" />
            </Button>
          </WithTooltip>
        </div>
      </div>

      {teams.length === 0 ? (
        <button
          type="button"
          className="mt-0.5 flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] leading-snug text-muted-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-foreground"
          onClick={() => void onCreate()}
        >
          <Plus className="size-4 shrink-0 opacity-60" />
          <span>New team</span>
        </button>
      ) : (
        <div className="mt-0.5 space-y-1">
          {visibleTeams.map((team) => {
            const expanded = openId === team.id;
            const lead = team.members.find((m) => m.role === "lead");
            const others = team.members.filter((m) => m.role !== "lead");
            const pulse = teamPulse(team, animations);
            const gated = team.approvalMode === "gated";
            return (
              <div key={team.id} className="rounded-lg">
                <div className="group flex items-center gap-1 rounded-lg px-1 hover:bg-sidebar-accent/35">
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 items-center gap-2 px-1.5 py-1.5 text-left text-[13px] text-sidebar-foreground"
                    onClick={() => setOpenId(expanded ? null : team.id)}
                  >
                    <span
                      className={cn("size-1.5 shrink-0 rounded-[2px]", pulse.tone)}
                      title={pulse.label}
                    />
                    <span className="min-w-0 flex-1 truncate font-medium">{team.title}</span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">
                      {1 + others.length}
                    </span>
                    {!expanded ? (
                      <span className="shrink-0 text-[10px] uppercase tracking-wide text-muted-foreground/80">
                        {pulse.label}
                      </span>
                    ) : null}
                  </button>
                  <button
                    type="button"
                    className="hidden px-1.5 text-[11px] text-muted-foreground group-hover:inline hover:text-destructive"
                    onClick={() => void DeleteTeam(team.id).then(refresh)}
                  >
                    Remove
                  </button>
                </div>
                {expanded ? (
                  <div className="mb-1 ml-2 space-y-1 border-l border-sidebar-border/60 pl-2">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-1.5 py-0.5 text-[10.5px] text-muted-foreground">
                      <button
                        type="button"
                        className="hover:text-foreground"
                        onClick={() =>
                          void SetTeamApprovalMode(
                            team.id,
                            gated ? "autonomous" : "gated"
                          ).then(refresh)
                        }
                      >
                        {gated ? "Gated" : "Autonomous"}
                      </button>
                      {team.status === "paused" ? (
                        <button
                          type="button"
                          className="hover:text-foreground"
                          onClick={() => void ResumeTeam(team.id).then(refresh)}
                        >
                          Resume
                        </button>
                      ) : team.status === "active" || team.status === "awaiting-approval" ? (
                        <button
                          type="button"
                          className="hover:text-foreground"
                          onClick={() => void PauseTeam(team.id).then(refresh)}
                        >
                          Pause
                        </button>
                      ) : null}
                      {gated && !team.openGate ? (
                        <button
                          type="button"
                          className="hover:text-foreground"
                          onClick={() => {
                            const summary =
                              window.prompt("What needs approval?", "Ready to proceed?") || "";
                            if (!summary.trim()) return;
                            const asker =
                              others.find((m) => m.state !== "dismissed")?.sessionId ||
                              lead?.sessionId ||
                              "";
                            void RequestTeamGate(team.id, asker, "checkpoint", summary.trim()).then(
                              refresh
                            );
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
                          team.members.find((m) => m.sessionId === team.openGate?.sessionId)
                            ?.name || undefined
                        }
                        onResolved={refresh}
                      />
                    ) : null}

                    {/* Quiet seat map: lead on top, members as a short vertical rail. */}
                    <div className="relative space-y-0.5">
                      {[lead, ...others].filter(Boolean).map((m, index) => {
                        const member = m as TeamMember;
                        const anim = animations[member.sessionId] || "none";
                        const isLead = member.role === "lead";
                        const label = member.name || roleDisplay(member, roles);
                        const status = memberStatusLabel(member.state, anim);
                        const seat = roleDisplay(member, roles);
                        return (
                          <div
                            key={member.sessionId}
                            className="group/member relative flex items-center gap-2 rounded-md px-1.5 py-1 text-[12.5px] text-muted-foreground hover:bg-sidebar-accent/35 hover:text-sidebar-foreground"
                          >
                            {index > 0 ? (
                              <span
                                className="absolute -left-[9px] top-1/2 h-px w-2 bg-sidebar-border/80"
                                aria-hidden
                              />
                            ) : null}
                            <span
                              className={cn(
                                "size-1.5 shrink-0 rounded-[2px]",
                                memberStatusTone(member.state, anim)
                              )}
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
                                {member.adapterId
                                  ? ` · ${adapterLabel(clis, member.adapterId)}`
                                  : ""}
                              </span>
                            </button>
                            <span className="shrink-0 text-[10px] uppercase tracking-wide opacity-60">
                              {status}
                            </span>
                            {!isLead && member.state !== "dismissed" ? (
                              <button
                                type="button"
                                className="hidden text-[10px] group-hover/member:inline hover:text-foreground"
                                onClick={() =>
                                  void SetTeamMemberState(
                                    team.id,
                                    member.sessionId,
                                    "dismissed"
                                  ).then(refresh)
                                }
                              >
                                Dismiss
                              </button>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
