import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeftRight,
  ArrowUpRight,
  Bot,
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
import { IconButton } from "@/components/ui/icon-button";
import { botActions } from "@/features/bots/botActions";
import type { BotRowData } from "@/features/bots/types";
import { ChatPanel } from "@/features/chat/ChatPanel";
import { confirm } from "@/lib/confirm";
import { fade } from "@/lib/motion";
import { projectAccent } from "@/lib/projectColors";
import { focusSession } from "@/lib/sessions";
import { orchestratorTabId } from "@/lib/workspaceTabs";
import { cn } from "@/lib/utils";
import { useBots } from "@/queries";
import { useUI } from "@/store/ui";
import { adapterLabel } from "./adapterLabels";
import { CoordinationTimeline } from "./CoordinationTimeline";
import { messageKindColor, messageKindLabel, previewMessageBody } from "./graphGeometry";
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
import {
  effectiveOrchestratorLayout,
  swapPanes,
  type NarrowLogOverride,
  type OrchestratorViewLayout,
} from "./paneLayout";
import { loadOrchestratorViewLayout, saveOrchestratorViewLayout } from "./orchestratorViewLayout";
import { useOrchestratorMessages } from "./useOrchestratorMessages";
import { refreshOrchestrators, orchestratorEnded, useOrchestratorsData, type OrchestratorItem } from "./useOrchestrators";

const fail = (fallback: string) => (e: unknown) =>
  toast.error(String((e as { message?: string })?.message || e || fallback));

function orchestratorStatusLabel(status: string, hasGate: boolean): { text: string; tone: string } {
  if (hasGate || status === "awaiting-approval") return { text: "Awaiting approval", tone: "text-status-waiting" };
  if (status === "paused") return { text: "Paused", tone: "text-muted-foreground" };
  if (status === "done") return { text: "Done", tone: "text-status-success" };
  if (status === "cancelled") return { text: "Cancelled", tone: "text-muted-foreground" };
  if (status === "archived") return { text: "Archived", tone: "text-muted-foreground" };
  return { text: "Active", tone: "text-status-running" };
}

function memberDisplayName(member: TeamCanvasMember): string {
  if (member.name?.trim()) return member.name.trim();
  if (member.role === "lead") return "Lead";
  return member.role ? member.role.charAt(0).toUpperCase() + member.role.slice(1) : "Member";
}

/** Graph, coordination log and a member's live chat side by side: each hides, resizes and trades places. */
export function OrchestratorView({ orchestrator, paneId }: { orchestrator: OrchestratorItem; paneId: string }) {
  const { roles, clis } = useOrchestratorsData();
  const { data: bots } = useBots();
  const leadId = orchestrator.leadSessionId;
  const keeper = orchestrator.keptBy
    ? (bots as BotRowData[] | undefined)?.find((b) => b.id === orchestrator.keptBy)
    : undefined;
  const kept = Boolean(orchestrator.keptBy);
  const handBackBotId = useUI((s) => {
    if (orchestrator.keptBy || !leadId) return undefined;
    const run = s.sessions.find((x) => x.id === leadId)?.botRun;
    return run && !run.readOnly ? run.botId : undefined;
  });
  const handBackBot = handBackBotId
    ? (bots as BotRowData[] | undefined)?.find((b) => b.id === handBackBotId)
    : undefined;
  const projectAccentColor = useUI((s) => {
    const p = s.projects.find((x) => x.id === orchestrator.projectId);
    return p ? projectAccent(p.color) : undefined;
  });
  const accent = keeper?.color || projectAccentColor;
  const members = orchestrator.members as TeamCanvasMember[];
  const activeMembers = useMemo(() => members.filter((m) => m.state !== "dismissed"), [members]);
  const { messages, send } = useOrchestratorMessages(orchestrator.id);
  const [layout, setLayout] = useState<OrchestratorViewLayout>(loadOrchestratorViewLayout);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(
    () => orchestrator.leadSessionId || members[0]?.sessionId || null
  );
  const selectedAnim = useUI((s) => (selectedSessionId ? s.paneAnimations[selectedSessionId] : undefined));

  // Measure the view so the coordination log auto-folds away transiently on
  // narrow viewports without overwriting the user's saved layout preference.
  const rootRef = useRef<HTMLDivElement>(null);
  const [viewWidth, setViewWidth] = useState(0);
  const [narrowLogOverride, setNarrowLogOverride] = useState<NarrowLogOverride>(null);

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const sync = () => {
      const next = Math.round(el.getBoundingClientRect().width);
      setViewWidth((cur) => (cur === next ? cur : next));
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const { layout: viewLayout, narrowForLog } = useMemo(
    () => effectiveOrchestratorLayout(layout, viewWidth, narrowLogOverride),
    [layout, viewWidth, narrowLogOverride]
  );

  useEffect(() => {
    if (!narrowForLog) setNarrowLogOverride(null);
  }, [narrowForLog]);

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

  const toggleLog = useCallback(() => {
    if (narrowForLog) {
      setNarrowLogOverride(viewLayout.log ? "hide" : "show");
      return;
    }
    patchLayout({ log: !layout.log });
  }, [narrowForLog, viewLayout.log, layout.log, patchLayout]);

  const showLog = useCallback(() => {
    if (narrowForLog) {
      setNarrowLogOverride("show");
      return;
    }
    patchLayout({ log: true });
  }, [narrowForLog, patchLayout]);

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

  const memberNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of members) map.set(m.sessionId, memberDisplayName(m));
    return map;
  }, [members]);

  const latestMessage = messages.length > 0 ? messages[messages.length - 1] : null;
  const tickerFrom = latestMessage
    ? latestMessage.fromName || (latestMessage.fromSessionId ? memberNames.get(latestMessage.fromSessionId) : null) || "You"
    : null;
  const tickerTo = latestMessage
    ? latestMessage.toName || (latestMessage.toSessionId ? memberNames.get(latestMessage.toSessionId) : null)
    : null;
  const tickerPreview = latestMessage ? previewMessageBody(latestMessage.body, 80) : "";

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
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Coordination ticker: when the log pane is hidden or folded on a narrow
          viewport, stream the latest handoff quietly at the top of the graph;
          clicking opens the full log. */}
      {!viewLayout.log && latestMessage ? (
        <div className="shrink-0 overflow-hidden border-b border-border/40 bg-card/30 px-3 py-1">
          <AnimatePresence mode="wait" initial={false}>
            <motion.button
              key={latestMessage.id}
              type="button"
              {...fade}
              onClick={showLog}
              title="Show coordination messages"
              className="flex w-full min-w-0 items-center gap-1.5 overflow-hidden rounded text-left text-meta transition-colors hover:text-foreground focus-ring"
            >
              <span
                className="size-1.5 shrink-0 rounded-full"
                style={{ background: messageKindColor(latestMessage.kind) }}
                aria-hidden
              />
              <span className="max-w-[45%] shrink truncate font-medium text-foreground/90">{tickerFrom}</span>
              {tickerTo ? (
                <>
                  <span className="shrink-0 text-muted-foreground">→</span>
                  <span className="max-w-[35%] shrink truncate font-medium text-foreground/90">{tickerTo}</span>
                </>
              ) : null}
              <span className="shrink-0 text-muted-foreground">·</span>
              <span className="shrink-0 font-mono text-micro uppercase tracking-wider text-muted-foreground">
                {messageKindLabel(latestMessage.kind)}
              </span>
              {tickerPreview ? (
                <span className="min-w-0 flex-1 truncate text-muted-foreground">
                  {tickerPreview}
                </span>
              ) : null}
            </motion.button>
          </AnimatePresence>
        </div>
      ) : null}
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
          onSendRelay={kept ? undefined : (from, relay, body) => send(from, body, relay)}
        />
        <OrchestratorPaneGrip pane="graph" className="absolute left-2.5 top-1 z-10" />
      </div>
    </div>
  );

  const chatPane = (
    <>
      <div className="flex h-8 shrink-0 items-center gap-2 border-b border-border/60 px-3 text-xs">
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
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-meta text-muted-foreground transition-colors hover:bg-hover hover:text-foreground focus-ring"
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
          <div className="flex size-full items-center justify-center text-xs text-muted-foreground">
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
      {active && !kept ? (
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
    <div ref={rootRef} className="@container/orchestrator flex size-full min-h-0 flex-col bg-panel">
      <header className="flex h-11 shrink-0 items-center gap-2 border-b border-border/60 px-3.5">
        <Network className="size-4 shrink-0" style={accent ? { color: accent } : undefined} />
        <span className="min-w-0 truncate text-sm font-semibold tracking-tight">{orchestrator.title}</span>
        <span className={cn("shrink-0 text-xs font-medium", status.tone)}>{status.text}</span>
        <span className="hidden shrink-0 items-center gap-2 @min-[860px]/orchestrator:inline-flex">
          <OrchestratorElapsed startedAt={orchestrator.createdAt} endedAt={orchestrator.endedAt} />
          <span className="shrink-0 text-meta tabular-nums text-muted-foreground">
            {activeMembers.length} on the team
          </span>
        </span>
        <div className="flex-1" />
        <OrchestratorBriefPopover orchestrator={orchestrator} roles={roles} clis={clis} />
        {/* A bot's team is the bot's to steer; approvals stay the user's. */}
        {kept && leadId ? (
          <>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              title={`Take over from ${keeper?.name || "bot"}`}
              className="text-muted-foreground hover:text-foreground"
              onClick={() => void botActions.setRunAccess(leadId, false)}
            >
              <Bot />
              <span className="@max-[720px]/orchestrator:hidden">
                Take over from {keeper?.name || "bot"}
              </span>
            </Button>
            {active ? (
              <IconButton
                label="Stop"
                size="md"
                tone="danger"
                onClick={() => void botActions.stopRun(leadId)}
              >
                <CircleStop />
              </IconButton>
            ) : null}
          </>
        ) : null}
        {!kept && handBackBot && leadId ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            title={`Let ${handBackBot.name} manage it`}
            className="text-muted-foreground hover:text-foreground"
            onClick={() => void botActions.setRunAccess(leadId, true)}
          >
            <Bot />
            <span className="@max-[720px]/orchestrator:hidden">
              Let {handBackBot.name} manage it
            </span>
          </Button>
        ) : null}
        {active && !kept ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            title={gated ? "Gated at handoffs" : "Autonomous"}
            className="text-muted-foreground hover:text-foreground"
            onClick={() =>
              void SetOrchestratorApprovalMode(orchestrator.id, gated ? "autonomous" : "gated")
                .then(() => refreshOrchestrators())
                .catch(fail("Could not change approval"))
            }
          >
            <ShieldCheck />
            <span className="@max-[720px]/orchestrator:hidden">{gated ? "Gated" : "Autonomous"}</span>
          </Button>
        ) : null}
        {active && !kept ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            title={paused ? "Resume orchestrator" : "Pause orchestrator"}
            className="text-muted-foreground hover:text-foreground"
            onClick={() =>
              void (paused ? ResumeOrchestrator(orchestrator.id) : PauseOrchestrator(orchestrator.id))
                .then(() => refreshOrchestrators())
                .catch(fail(paused ? "Could not resume" : "Could not pause"))
            }
          >
            {paused ? <Play /> : <Pause />}
            <span className="@max-[720px]/orchestrator:hidden">{paused ? "Resume" : "Pause"}</span>
          </Button>
        ) : null}
        {active && !kept ? (
          <IconButton
            label="Cancel orchestrator"
            size="md"
            tone="danger"
            onClick={() => void onCancel()}
          >
            <CircleStop />
          </IconButton>
        ) : null}
        <div className="mx-0.5 h-4 w-px bg-border/60" />
        <OrchestratorViewPaneToggle
          label="Graph"
          on={viewLayout.graph}
          icon={<Network className="size-3.5" />}
          onClick={() => patchLayout({ graph: !layout.graph })}
        />
        <OrchestratorViewPaneToggle
          label="Chat"
          on={viewLayout.chat}
          icon={<MessageSquare className="size-3.5" />}
          onClick={() => patchLayout({ chat: !layout.chat })}
        />
        <OrchestratorViewPaneToggle
          label="Log"
          on={viewLayout.log}
          icon={<ScrollText className="size-3.5" />}
          onClick={toggleLog}
        />
        <IconButton
          label="Swap graph and chat"
          size="md"
          disabled={!viewLayout.graph || !viewLayout.chat}
          onClick={() => patchLayout({ order: swapPanes(layout.order, "graph", "chat") })}
        >
          <ArrowLeftRight />
        </IconButton>
      </header>

      {orchestrator.openGate ? (
        <OrchestratorGateBar
          key={orchestrator.openGate.id}
          layout="bar"
          gate={orchestrator.openGate}
          memberLabel={members.find((m) => m.sessionId === orchestrator.openGate?.sessionId)?.name || undefined}
          onResolved={() => void refreshOrchestrators()}
        />
      ) : null}

      <OrchestratorMissingSkillsStrip missing={missing} onSelect={showMember} />

      <OrchestratorPanes
        layout={viewLayout}
        onLayout={patchLayout}
        panes={{ graph: graphPane, chat: chatPane, log: logPane }}
      />
    </div>
  );
}
