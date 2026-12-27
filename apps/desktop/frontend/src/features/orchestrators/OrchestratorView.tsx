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
import { CancelOrchestrator, PauseOrchestrator, ResumeOrchestrator, SetOrchestratorApprovalMode } from "../../../wailsjs/go/main/App";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { ChatPanel } from "@/features/chat/ChatPanel";
import { confirm } from "@/lib/confirm";
import { projectAccent } from "@/lib/projectColors";
import { focusSession } from "@/lib/sessions";
import { orchestratorTabId } from "@/lib/workspaceTabs";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { adapterLabel } from "./adapterLabels";
import { CoordinationTimeline } from "./CoordinationTimeline";
import { OrchestratorBriefPopover } from "./OrchestratorBriefPopover";
import { OrchestratorElapsed } from "./OrchestratorElapsed";
import { OrchestratorGateBar } from "./OrchestratorGateBar";
import { TeamGraph } from "./TeamGraph";
import { OrchestratorMessageComposer } from "./OrchestratorMessageComposer";
import { OrchestratorMissingSkillsStrip } from "./OrchestratorMissingSkillsStrip";
import { OrchestratorViewPaneToggle } from "./OrchestratorViewPaneToggle";
import { STATUS_COLOR, resolveMemberNodeStatus, type TeamCanvasMember } from "./TeamNode";
import { OrchestratorPaneGrip } from "./OrchestratorPaneGrip";
import { OrchestratorPanes } from "./OrchestratorPanes";
import { swapPanes, type OrchestratorViewLayout } from "./paneLayout";
import { loadOrchestratorViewLayout, saveOrchestratorViewLayout } from "./orchestratorViewLayout";
import { useOrchestratorMessages } from "./useOrchestratorMessages";
import { refreshOrchestrators, orchestratorEnded, useOrchestratorsData, type OrchestratorItem } from "./useOrchestrators";

const fail = (fallback: string) => (e: unknown) =>
  toast.error(String((e as { message?: string })?.message || e || fallback));

function orchestratorStatusLabel(status: string, hasGate: boolean): { text: string; tone: string } {
  if (hasGate || status === "awaiting-approval") return { text: "Awaiting approval", tone: "text-amber-500" };
  if (status === "paused") return { text: "Paused", tone: "text-muted-foreground" };
  if (status === "done") return { text: "Done", tone: "text-emerald-500" };
  if (status === "cancelled") return { text: "Cancelled", tone: "text-muted-foreground" };
  if (status === "archived") return { text: "Archived", tone: "text-muted-foreground" };
  return { text: "Active", tone: "text-sky-500" };
}

/** Graph, coordination log and a member's live chat side by side: each hides, resizes and trades places. */
export function OrchestratorView({ orchestrator, paneId }: { orchestrator: OrchestratorItem; paneId: string }) {
  const { roles, clis } = useOrchestratorsData();
  const accent = useUI((s) => {
    const p = s.projects.find((x) => x.id === orchestrator.projectId);
    return p ? projectAccent(p.color) : undefined;
  });
  const members = orchestrator.members as TeamCanvasMember[];
  const activeMembers = useMemo(() => members.filter((m) => m.state !== "dismissed"), [members]);
  const { messages, send } = useOrchestratorMessages(orchestrator.id);
  const [layout, setLayout] = useState<OrchestratorViewLayout>(loadOrchestratorViewLayout);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(
    () => orchestrator.leadSessionId || members[0]?.sessionId || null
  );
  const selectedAnim = useUI((s) => (selectedSessionId ? s.paneAnimations[selectedSessionId] : undefined));

  useEffect(() => {
    setSelectedSessionId((cur) =>
      cur && members.some((m) => m.sessionId === cur) ? cur : orchestrator.leadSessionId || members[0]?.sessionId || null
    );
  }, [orchestrator.leadSessionId, members]);

  const patchLayout = useCallback((patch: Partial<OrchestratorViewLayout>) => {
    setLayout((cur) => {
      const next = { ...cur, ...patch };
      if (!next.graph && !next.log && !next.chat) return cur;
      saveOrchestratorViewLayout(next);
      return next;
    });
  }, []);

  // Picking someone brings their chat back when it was hidden.
  const showMember = useCallback(
    (sessionId: string | null) => {
      setSelectedSessionId(sessionId);
      if (sessionId && !layout.chat) patchLayout({ chat: true });
    },
    [layout.chat, patchLayout]
  );

  const openInTab = useCallback((sessionId: string) => void focusSession(sessionId), []);

  const onCancel = async () => {
    const ok = await confirm({
      title: `Cancel orchestrator "${orchestrator.title}"?`,
      description: "Every member stops and is released.",
      confirmLabel: "Cancel orchestrator",
      destructive: true,
    });
    if (!ok) return;
    void CancelOrchestrator(orchestrator.id).then(() => refreshOrchestrators()).catch(fail("Could not cancel orchestrator"));
  };

  const selected = selectedSessionId ? members.find((m) => m.sessionId === selectedSessionId) : undefined;
  const selectedStatus = selected
    ? resolveMemberNodeStatus(selected.state, selectedAnim)
    : null;
  const gated = orchestrator.approvalMode === "gated";
  const paused = orchestrator.status === "paused";
  const active = !orchestratorEnded(orchestrator.status) && orchestrator.status !== "archived";
  const status = orchestratorStatusLabel(orchestrator.status, Boolean(orchestrator.openGate));
  const missing = orchestrator.missingSkills || [];

  const graphPane = (
    <div className="relative min-h-0 flex-1">
      <TeamGraph
        orchestratorId={orchestrator.id}
        leadSessionId={orchestrator.leadSessionId}
        accent={accent}
        members={members}
        messages={messages}
        roles={roles}
        clis={clis}
        selectedSessionId={selectedSessionId}
        onSelectSession={showMember}
        onJumpToSession={openInTab}
        onSendRelay={(from, relay, body) => send(from, body, relay)}
      />
      <OrchestratorPaneGrip pane="graph" className="absolute left-2.5 top-1 z-10" />
    </div>
  );

  const chatPane = (
    <>
      <div className="flex h-8 shrink-0 items-center gap-2 border-b border-border/60 px-3 text-[11.5px]">
        <OrchestratorPaneGrip pane="chat" />
        {selected && selectedStatus ? (
          <>
            <span className="size-1.5 shrink-0 rounded-full" style={{ background: STATUS_COLOR[selectedStatus.tone] }} />
            <span className="truncate font-medium text-foreground">{selected.name || selected.role}</span>
            {selected.adapterId ? (
              <span className="shrink-0 text-muted-foreground">{adapterLabel(clis, selected.adapterId)}</span>
            ) : null}
            <span className="text-muted-foreground/75">{selectedStatus.label}</span>
            <div className="flex-1" />
            <button
              type="button"
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:text-foreground"
              onClick={() => openInTab(selected.sessionId)}
            >
              Open in tab
              <ArrowUpRight className="size-3" />
            </button>
          </>
        ) : null}
      </div>
      <div className="min-h-0 flex-1">
        {selected ? (
          <ChatPanel
            key={selected.sessionId}
            sessionId={selected.sessionId}
            paneId={paneId}
            focusId={orchestratorTabId(orchestrator.id)}
          />
        ) : (
          <div className="flex size-full items-center justify-center text-[12px] text-muted-foreground">
            Pick a member.
          </div>
        )}
      </div>
    </>
  );

  const logPane = (
    <>
      <CoordinationTimeline
        messages={messages}
        members={members}
        selectedSessionId={selectedSessionId}
        onSelectSession={showMember}
        grip={<OrchestratorPaneGrip pane="log" />}
      />
      {active ? (
        <OrchestratorMessageComposer
          members={activeMembers}
          roles={roles}
          selectedSessionId={selectedSessionId}
          onSelect={setSelectedSessionId}
          onSend={send}
        />
      ) : null}
    </>
  );

  return (
    <div className="flex size-full min-h-0 flex-col bg-panel">
      <header className="flex h-11 shrink-0 items-center gap-2.5 border-b border-border/70 px-4">
        <Network className="size-4 shrink-0" style={accent ? { color: accent } : undefined} />
        <span className="min-w-0 truncate text-[13.5px] font-semibold tracking-tight">{orchestrator.title}</span>
        <span className={cn("shrink-0 text-[11.5px] font-medium", status.tone)}>{status.text}</span>
        <OrchestratorElapsed startedAt={orchestrator.createdAt} endedAt={orchestrator.endedAt} />
        <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
          {activeMembers.length} on the team
        </span>
        <div className="flex-1" />
        <OrchestratorBriefPopover orchestrator={orchestrator} roles={roles} clis={clis} />
        {active ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 gap-1.5 px-2 text-[11.5px] text-muted-foreground hover:text-foreground"
            onClick={() =>
              void SetOrchestratorApprovalMode(orchestrator.id, gated ? "autonomous" : "gated")
                .then(() => refreshOrchestrators())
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
              void (paused ? ResumeOrchestrator(orchestrator.id) : PauseOrchestrator(orchestrator.id))
                .then(() => refreshOrchestrators())
                .catch(fail(paused ? "Could not resume" : "Could not pause"))
            }
          >
            {paused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
            {paused ? "Resume" : "Pause"}
          </Button>
        ) : null}
        {active ? (
          <WithTooltip label="Cancel orchestrator">
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label="Cancel orchestrator"
              className="size-7 text-muted-foreground hover:text-destructive"
              onClick={() => void onCancel()}
            >
              <CircleStop className="size-3.5" />
            </Button>
          </WithTooltip>
        ) : null}
        <div className="mx-1 h-4 w-px bg-border/70" />
        <OrchestratorViewPaneToggle
          label="Graph"
          on={layout.graph}
          icon={<Network className="size-3.5" />}
          onClick={() => patchLayout({ graph: !layout.graph })}
        />
        <OrchestratorViewPaneToggle
          label="Chat"
          on={layout.chat}
          icon={<MessageSquare className="size-3.5" />}
          onClick={() => patchLayout({ chat: !layout.chat })}
        />
        <OrchestratorViewPaneToggle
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
            onClick={() => patchLayout({ order: swapPanes(layout.order, "graph", "chat") })}
          >
            <ArrowLeftRight className="size-3.5" />
          </button>
        </WithTooltip>
      </header>

      {orchestrator.openGate ? (
        <div className="shrink-0 border-b border-border/60 px-4 py-2">
          <OrchestratorGateBar
            key={orchestrator.openGate.id}
            gate={orchestrator.openGate}
            memberLabel={members.find((m) => m.sessionId === orchestrator.openGate?.sessionId)?.name || undefined}
            onResolved={() => void refreshOrchestrators()}
          />
        </div>
      ) : null}

      <OrchestratorMissingSkillsStrip missing={missing} onSelect={showMember} />

      <OrchestratorPanes
        layout={layout}
        onLayout={patchLayout}
        panes={{ graph: graphPane, chat: chatPane, log: logPane }}
      />
    </div>
  );
}
