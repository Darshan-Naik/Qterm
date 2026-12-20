import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeftRight,
  ArrowUpRight,
  CircleStop,
  MessageSquare,
  Network,
  Pause,
  Play,
  ScrollText,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { CancelTeam, PauseTeam, ResumeTeam, SetTeamApprovalMode } from "../../../wailsjs/go/main/App";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { ChatPanel } from "@/features/chat";
import { confirm } from "@/lib/confirm";
import { projectAccent } from "@/lib/projectColors";
import { focusSession } from "@/lib/sessions";
import { teamTabId } from "@/lib/workspaceTabs";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { adapterLabel } from "./adapterLabels";
import { CoordinationTimeline } from "./CoordinationTimeline";
import { TeamBriefPopover } from "./TeamBriefPopover";
import { TeamElapsed } from "./TeamElapsed";
import { TeamGateBar } from "./TeamGateBar";
import { TeamGraph } from "./TeamGraph";
import { TeamMessageComposer } from "./TeamMessageComposer";
import { TeamMissingSkillsStrip } from "./TeamMissingSkillsStrip";
import { TeamViewPaneToggle } from "./TeamViewPaneToggle";
import { STATUS_COLOR, resolveMemberNodeStatus, type TeamCanvasMember } from "./TeamNode";
import { loadTeamViewLayout, saveTeamViewLayout, type TeamViewLayout } from "./teamViewLayout";
import { useTeamMessages } from "./useTeamMessages";
import { refreshTeams, teamEnded, useTeamsData, type TeamItem } from "./useTeams";

const fail = (fallback: string) => (e: unknown) =>
  toast.error(String((e as { message?: string })?.message || e || fallback));

function teamStatusLabel(status: string, hasGate: boolean): { text: string; tone: string } {
  if (hasGate || status === "awaiting-approval") return { text: "Awaiting approval", tone: "text-amber-500" };
  if (status === "paused") return { text: "Paused", tone: "text-muted-foreground" };
  if (status === "done") return { text: "Done", tone: "text-emerald-500" };
  if (status === "cancelled") return { text: "Cancelled", tone: "text-muted-foreground" };
  if (status === "archived") return { text: "Archived", tone: "text-muted-foreground" };
  return { text: "Active", tone: "text-sky-500" };
}

/** Graph, coordination log and a member's live chat side by side, each pane hideable. */
export function TeamView({ team, paneId }: { team: TeamItem; paneId: string }) {
  const { roles, clis } = useTeamsData();
  const paneAnimations = useUI((s) => s.paneAnimations);
  const accent = useUI((s) => {
    const p = s.projects.find((x) => x.id === team.projectId);
    return p ? projectAccent(p.color) : undefined;
  });
  const members = team.members as TeamCanvasMember[];
  const activeMembers = useMemo(() => members.filter((m) => m.state !== "dismissed"), [members]);
  const { messages, send } = useTeamMessages(team.id);
  const [layout, setLayout] = useState<TeamViewLayout>(loadTeamViewLayout);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(
    () => team.leadSessionId || members[0]?.sessionId || null
  );

  useEffect(() => {
    setSelectedSessionId((cur) =>
      cur && members.some((m) => m.sessionId === cur) ? cur : team.leadSessionId || members[0]?.sessionId || null
    );
  }, [team.leadSessionId, members]);

  const patchLayout = useCallback((patch: Partial<TeamViewLayout>) => {
    setLayout((cur) => {
      const next = { ...cur, ...patch };
      if (!next.graph && !next.log && !next.chat) return cur;
      saveTeamViewLayout(next);
      return next;
    });
  }, []);

  const openInTab = useCallback((sessionId: string) => void focusSession(sessionId), []);

  const onCancel = async () => {
    const ok = await confirm({
      title: `Cancel team "${team.title}"?`,
      description: "Every member stops and is released.",
      confirmLabel: "Cancel team",
      destructive: true,
    });
    if (!ok) return;
    void CancelTeam(team.id).then(() => refreshTeams()).catch(fail("Could not cancel team"));
  };

  const selected = selectedSessionId ? members.find((m) => m.sessionId === selectedSessionId) : undefined;
  const selectedStatus = selected
    ? resolveMemberNodeStatus(selected.state, paneAnimations[selected.sessionId])
    : null;
  const gated = team.approvalMode === "gated";
  const paused = team.status === "paused";
  const active = !teamEnded(team.status) && team.status !== "archived";
  const status = teamStatusLabel(team.status, Boolean(team.openGate));
  const missing = team.missingSkills || [];

  const graphPane = layout.graph ? (
    <div key="graph" className="min-h-0 min-w-0 flex-1">
      <TeamGraph
        teamId={team.id}
        leadSessionId={team.leadSessionId}
        accent={accent}
        members={members}
        messages={messages}
        roles={roles}
        clis={clis}
        selectedSessionId={selectedSessionId}
        onSelectSession={setSelectedSessionId}
        onJumpToSession={openInTab}
        onSendRelay={(from, relay, body) => send(from, body, relay)}
      />
    </div>
  ) : null;

  const chatPane = layout.chat ? (
    <div
      key="chat"
      className={cn(
        "flex min-h-0 min-w-0 flex-1 flex-col border-border/70",
        layout.chatFirst ? "border-r" : layout.graph ? "border-l" : ""
      )}
    >
      {selected && selectedStatus ? (
        <div className="flex h-8 shrink-0 items-center gap-2 border-b border-border/60 px-3 text-[11.5px]">
          <span className="size-1.5 shrink-0 rounded-full" style={{ background: STATUS_COLOR[selectedStatus.tone] }} />
          <span className="truncate font-medium text-foreground">{selected.name || selected.role}</span>
          {selected.adapterId ? (
            <span className="shrink-0 text-muted-foreground">{adapterLabel(clis, selected.adapterId)}</span>
          ) : null}
          <span className="text-muted-foreground/75">{selectedStatus.label}</span>
          <div className="flex-1" />
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:text-foreground"
            onClick={() => openInTab(selected.sessionId)}
          >
            Open in tab
            <ArrowUpRight className="size-3" />
          </button>
        </div>
      ) : null}
      <div className="min-h-0 flex-1">
        {selected ? (
          <ChatPanel
            key={selected.sessionId}
            sessionId={selected.sessionId}
            paneId={paneId}
            focusId={teamTabId(team.id)}
          />
        ) : (
          <div className="flex size-full items-center justify-center text-[12px] text-muted-foreground">
            Pick a member.
          </div>
        )}
      </div>
    </div>
  ) : null;

  return (
    <div className="flex size-full min-h-0 flex-col bg-panel">
      <header className="flex h-11 shrink-0 items-center gap-2.5 border-b border-border/70 px-4">
        <Network className="size-4 shrink-0" style={accent ? { color: accent } : undefined} />
        <span className="min-w-0 truncate text-[13.5px] font-semibold tracking-tight">{team.title}</span>
        <span className={cn("shrink-0 text-[11.5px] font-medium", status.tone)}>{status.text}</span>
        <TeamElapsed startedAt={team.createdAt} endedAt={team.endedAt} />
        <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
          {activeMembers.length} on the team
        </span>
        <div className="flex-1" />
        <TeamBriefPopover team={team} roles={roles} clis={clis} />
        {active ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 gap-1.5 px-2 text-[11.5px] text-muted-foreground hover:text-foreground"
            onClick={() =>
              void SetTeamApprovalMode(team.id, gated ? "autonomous" : "gated")
                .then(() => refreshTeams())
                .catch(fail("Could not change approval"))
            }
          >
            <ShieldCheck className="size-3.5" />
            {gated ? "Gated" : "Autonomous"}
          </Button>
        ) : null}
        {active ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 gap-1.5 px-2 text-[11.5px] text-muted-foreground hover:text-foreground"
            onClick={() =>
              void (paused ? ResumeTeam(team.id) : PauseTeam(team.id))
                .then(() => refreshTeams())
                .catch(fail(paused ? "Could not resume" : "Could not pause"))
            }
          >
            {paused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
            {paused ? "Resume" : "Pause"}
          </Button>
        ) : null}
        {active ? (
          <WithTooltip label="Cancel team">
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label="Cancel team"
              className="size-7 text-muted-foreground hover:text-destructive"
              onClick={() => void onCancel()}
            >
              <CircleStop className="size-3.5" />
            </Button>
          </WithTooltip>
        ) : null}
        <div className="mx-1 h-4 w-px bg-border/70" />
        <TeamViewPaneToggle
          label="Graph"
          on={layout.graph}
          icon={<Network className="size-3.5" />}
          onClick={() => patchLayout({ graph: !layout.graph })}
        />
        <TeamViewPaneToggle
          label="Chat"
          on={layout.chat}
          icon={<MessageSquare className="size-3.5" />}
          onClick={() => patchLayout({ chat: !layout.chat })}
        />
        <TeamViewPaneToggle
          label="Log"
          on={layout.log}
          icon={<ScrollText className="size-3.5" />}
          onClick={() => patchLayout({ log: !layout.log })}
        />
        <WithTooltip label="Swap graph and chat">
          <button
            type="button"
            disabled={!layout.graph || !layout.chat}
            className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:text-foreground disabled:opacity-40"
            onClick={() => patchLayout({ chatFirst: !layout.chatFirst })}
          >
            <ArrowLeftRight className="size-3.5" />
          </button>
        </WithTooltip>
      </header>

      {team.openGate ? (
        <div className="shrink-0 border-b border-border/60 px-4 py-2">
          <TeamGateBar
            gate={team.openGate}
            memberLabel={members.find((m) => m.sessionId === team.openGate?.sessionId)?.name || undefined}
            onResolved={() => void refreshTeams()}
          />
        </div>
      ) : null}

      <TeamMissingSkillsStrip missing={missing} onSelect={setSelectedSessionId} />

      <div className="flex min-h-0 flex-1">
        {layout.chatFirst ? [chatPane, graphPane] : [graphPane, chatPane]}
        {layout.log ? (
          <aside className="flex w-[22rem] shrink-0 flex-col border-l border-border/70">
            <CoordinationTimeline
              messages={messages}
              members={members}
              selectedSessionId={selectedSessionId}
              onSelectSession={setSelectedSessionId}
            />
            {active ? (
              <TeamMessageComposer
                members={activeMembers}
                roles={roles}
                selectedSessionId={selectedSessionId}
                onSelect={setSelectedSessionId}
                onSend={send}
              />
            ) : null}
          </aside>
        ) : null}
      </div>
    </div>
  );
}
