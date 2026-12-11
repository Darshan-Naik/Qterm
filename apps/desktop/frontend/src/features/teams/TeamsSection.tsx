import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import {
  CreateTeam,
  DefaultAdapterID,
  DeleteTeam,
  ListAgentCLIs,
  ListTeams,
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

type TeamMember = {
  teamId: string;
  sessionId: string;
  role: string;
  name?: string;
  adapterId?: string;
  state?: string;
};

type TeamRow = {
  id: string;
  title: string;
  projectId?: string;
  leadSessionId?: string;
  status: string;
  members: TeamMember[];
};

type PaneAnim = Record<string, string | undefined>;

function memberStatusTone(state: string | undefined, anim: string): string {
  if (state === "dismissed") return "bg-muted-foreground/35";
  if (state === "done" || anim === "task_complete") return "bg-emerald-500/75";
  if (state === "waiting" || anim === "action_required") return "bg-amber-500/75";
  if (anim === "thinking" || anim === "tool_use" || anim === "running" || anim === "editing") {
    return "bg-sky-500/75";
  }
  return "bg-muted-foreground/45";
}

function memberStatusLabel(state: string | undefined, anim: string): string {
  if (state === "dismissed") return "Dismissed";
  if (state === "done" || anim === "task_complete") return "Done";
  if (state === "waiting" || anim === "action_required") return "Needs you";
  if (anim === "thinking" || anim === "tool_use" || anim === "running" || anim === "editing") {
    return "Working";
  }
  return state === "active" ? "Ready" : state || "Ready";
}

function teamPulse(team: TeamRow, animations: PaneAnim): { label: string; tone: string } {
  if (team.status === "done" || team.status === "archived") {
    return { label: team.status === "archived" ? "Archived" : "Done", tone: "bg-muted-foreground/40" };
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
    if (label === "Needs you") needs = true;
    else if (label === "Working") working = true;
    else if (label === "Done") done += 1;
  }
  if (needs) return { label: "Needs you", tone: "bg-amber-500/75" };
  if (working) return { label: "Working", tone: "bg-sky-500/75" };
  if (live > 0 && done === live) return { label: "Done", tone: "bg-emerald-500/75" };
  return { label: "Ready", tone: "bg-muted-foreground/45" };
}

function pickAdapter(adapters: AgentCLIOption[], preferred: string, promptLabel: string): string {
  let chosen = preferred && adapters.some((a) => a.id === preferred) ? preferred : adapters[0]?.id || "";
  if (adapters.length <= 1) return chosen;
  const choices = adapters.map((a, i) => `${i + 1}) ${a.name || a.id}`).join("\n");
  const pick = window.prompt(`${promptLabel}\n${choices}\n\nEnter number`, "1");
  const idx = Math.max(1, Number(pick) || 1) - 1;
  return adapters[Math.min(idx, adapters.length - 1)]?.id || chosen;
}

/** Multi-agent teams rail: lead, members, and quiet status. */
export function TeamsSection() {
  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [clis, setClis] = useState<AgentCLIOption[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const animations = useUI((s) => s.paneAnimations);
  const adapters = useMemo(() => installedAdapters(clis), [clis]);

  const refresh = useCallback(() => {
    void ListTeams().then((list) => setTeams(((list as TeamRow[]) || []).slice()));
    void ListAgentCLIs().then((list) => setClis(((list as AgentCLIOption[]) || []).slice()));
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
    const members: { role: string; name: string; adapterId: string }[] = [];
    if (adapters.length > 1) {
      const add = window.prompt("Add a member on another agent? (y/n)", "y");
      if ((add || "y").trim().toLowerCase().startsWith("y")) {
        const others = adapters.filter((a) => a.id !== leadAdapter);
        const pool = others.length > 0 ? others : adapters;
        const memberAdapter = pickAdapter(pool, pool[0]?.id || "", "Member agent:");
        members.push({ role: "member", name: "", adapterId: memberAdapter });
      }
    }
    const team = await CreateTeam({
      title: title.trim(),
      projectId: "",
      lead: { role: "lead", name: "", adapterId: leadAdapter || "" },
      members,
    });
    if (team?.leadSessionId) focusSession(team.leadSessionId);
    setOpenId(team?.id || null);
    refresh();
  };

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
          {teams.map((team) => {
            const expanded = openId === team.id;
            const lead = team.members.find((m) => m.role === "lead");
            const others = team.members.filter((m) => m.role !== "lead");
            const pulse = teamPulse(team, animations);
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
                  <div className="mb-1 ml-2 space-y-0.5 border-l border-sidebar-border/60 pl-2">
                    {[lead, ...others].filter(Boolean).map((m) => {
                      const member = m as TeamMember;
                      const anim = animations[member.sessionId] || "none";
                      const isLead = member.role === "lead";
                      const label =
                        member.name ||
                        (isLead ? "Lead" : "Member");
                      const status = memberStatusLabel(member.state, anim);
                      return (
                        <div
                          key={member.sessionId}
                          className="group/member flex items-center gap-2 rounded-md px-1.5 py-1 text-[12.5px] text-muted-foreground hover:bg-sidebar-accent/35 hover:text-sidebar-foreground"
                        >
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
                              {adapterLabel(clis, member.adapterId || "")}
                            </span>
                          </button>
                          <span className="shrink-0 text-[10px] uppercase tracking-wide opacity-60">
                            {isLead ? "Lead" : status}
                          </span>
                          {!isLead && member.state !== "dismissed" ? (
                            <button
                              type="button"
                              className="hidden text-[10px] group-hover/member:inline hover:text-foreground"
                              onClick={() =>
                                void SetTeamMemberState(team.id, member.sessionId, "dismissed").then(
                                  refresh
                                )
                              }
                            >
                              Dismiss
                            </button>
                          ) : null}
                        </div>
                      );
                    })}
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
