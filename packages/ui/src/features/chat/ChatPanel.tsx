import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { Paperclip, Undo2 } from "lucide-react";
import { toast } from "sonner";
import {
  ChatInterrupt,
  ChatRespondApproval,
  ChatRespondForm,
  ChatRespondPermission,
  ChatRespondRecovery,
  ChatRewindPreview,
  ChatRewindToWithFiles,
  ChatRunShell,
  ChatSetEffort,
  ChatSetModel,
  ChatSetBoosts,
  ChatSetHandoffBrief,
  ChatSetPermissionMode,
  ChatSwitchAdapter,
  ChatSideClose,
  ChatSideInterrupt,
  ChatSideRespondApproval,
  ChatSideSend,
  ChatUndoRewind,
  PromoteToOrchestrator,
  SessionManager,
  SetFocusedSession,
} from "../../../wailsjs/go/main/App";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { BotJobsPanel, BotWorkerPane } from "@/features/bots";
import { doodlePlace, useDoodle } from "@/features/doodle";
import { ManagedBar } from "@/features/managed";
import { rememberSessionAgent } from "@/features/new-chat/useNewChatAgent";
import { openOrchestratorView } from "@/features/orchestrators/openOrchestratorView";
import { refreshOrchestrators } from "@/features/orchestrators/useOrchestrators";
import { MachineAwayBar } from "@/features/machines";
import { useSessionAway } from "@/hooks/useSessionMachine";
import { machineOfPath } from "@/lib/machineNames";
import { useSessionViewLocked } from "@/features/panes/viewLock";
import {
  ExtensionChatTimeline,
  ExtensionComposerActions,
  useExtensionChatParts,
} from "@/features/extensions";
import { confirm } from "@/lib/confirm";
import { projectAccent } from "@/lib/projectColors";
import { isUnbound } from "@/lib/sessions";
import { dismissSessionComplete } from "@/lib/sessionAnim";
import { forkSessionFrom } from "@/lib/sessionArchive";
import { useBots } from "@/queries";
import { cn } from "@/lib/utils";
import { uiStore, useUI } from "@/store/ui";
import {
  ApprovalKeysContext,
  consumeApprovalReveal,
  onApprovalReveal,
  useApprovalKeys,
} from "@/features/approvals";
import { ChatApprovalBanner } from "./ChatApprovalBanner";
import { ChatComposer, type ChatComposerHandle } from "./ChatComposer";
import { typedMessages } from "./botMessages";
import { isChatUnstarted } from "./chatEvents";
import { ChatPlanCard } from "./ChatPlanCard";
import {
  ChatProviderHandoffDialog,
  type PendingHandoff,
} from "./ChatProviderHandoffDialog";
import { ChatSidePanel } from "./ChatSidePanel";
import { ChatTaskPane } from "./ChatTaskPane";
import { ChatTimeline } from "./ChatTimeline";
import { DelegatesBar, StartedSessionPane } from "./delegation";
import type { ChatInsert } from "./composer/addNotesToChat";
import { errorMessage } from "@/lib/errorMessage";
import { nearestEffort } from "@/lib/effort";
import { modeInForce } from "@/lib/permissionModes";
import { providerLabel } from "@/lib/providers";
import { useChatAgents } from "./composer/useChatAgents";
import { HandoffDivider } from "./HandoffDivider";
import { useComposerActions } from "./composer/useComposerActions";
import { LimitResumeBar } from "./LimitResumeBar";
import { findDockedPlan } from "./planSteps";
import { isDelegateTool } from "./timeline";
import { useChatDrop } from "./useChatDrop";
import { useChatSession } from "./useChatSession";
import { useNextStep } from "./useNextStep";
import { toggleSessionBeside, useSessionBeside } from "./useSessionBeside";
import type {
  ChatApprovalResponse,
  ChatBackgroundTask,
  ChatItem,
  SessionManagerInfo,
} from "./types";

/** Sessions whose side chat drawer is currently open (survives tab switches until closed). */
const openSideSessions = new Set<string>();

/** What is under the conversation, as wide as it. */
const FOOT = "mx-auto w-full max-w-5xl shrink-0 px-2.5 pb-5 pt-1 narrow:pb-2 @md/chat-panel:px-6";
/** Never pushed out of a short panel by what stands over the message box. */
const SHORT =
  "[@container_chat-panel_(height<560px)]:max-h-[calc(100%-1.5rem)] [@container_chat-panel_(height<560px)]:pb-2";

export function ChatPanel({
  sessionId,
  paneId,
  focusId,
}: {
  sessionId: string;
  paneId?: string;
  /** The tab a click focuses, when this chat sits inside another tab (an orchestrator's, a schedule's). */
  focusId?: string;
}) {
  const {
    state,
    side,
    commands,
    approvals,
    sideApprovals,
    modelsSnap,
    dismissApproval,
    dismissSideApproval,
    optimisticChoice,
    loaded,
  } = useChatSession(sessionId);
  const chatParts = useExtensionChatParts();
  const sessionProjectId = useUI((s) => s.sessions.find((x) => x.id === sessionId)?.projectId || "");
  const sessionAdapterId = useUI(
    (s) => s.sessions.find((x) => x.id === sessionId)?.adapterId || s.sessionAgents[sessionId] || ""
  );
  const [manager, setManager] = useState<SessionManagerInfo | null>(null);
  const [sideOpen, setSideOpen] = useState(() => openSideSessions.has(sessionId));
  const [handoff, setHandoff] = useState<PendingHandoff | null>(null);
  // The background task whose work is open beside the chat.
  const [openTask, setOpenTask] = useState<ChatBackgroundTask | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<ChatComposerHandle>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [boxEmpty, setBoxEmpty] = useState(false);
  const [scrollToEndToken, setScrollToEndToken] = useState(0);
  const { keys: approvalKeys, onKeyDownCapture: onBoxKey } = useApprovalKeys({
    boxRef,
    boxEmpty,
    focusBox: () => composerRef.current?.focus(),
  });
  const { data: botsData } = useBots();
  const ownBot = useMemo(() => {
    const list = Array.isArray(botsData)
      ? (botsData as Array<{ id: string; name: string; sessionId?: string; unread?: number }>)
      : [];
    return list.find((b) => b.sessionId === sessionId) ?? null;
  }, [botsData, sessionId]);

  const [besideId, setBesideId] = useSessionBeside(sessionId);
  // A bot's own worker is shown with its job; anything else an agent started, as it is.
  const besideIsWorker = useUI((s) => !!ownBot && s.sessions.find((x) => x.id === besideId)?.createdBy !== "agent");
  const openStarted = useCallback(
    (id: string) => {
      setOpenTask(null);
      toggleSessionBeside(sessionId, id);
    },
    [sessionId]
  );
  const closeBeside = useCallback(() => {
    setOpenTask(null);
    setBesideId(null);
  }, [setBesideId]);
  // The composer is set up with whoever answers the next message; the rest is the
  // agent's the chat has.
  const answeringId = modelsSnap?.adapterId || sessionAdapterId;
  const ownAdapterId = state.nextAgent ? sessionAdapterId : answeringId;
  const canBranch = !!modelsSnap?.providers?.find((p) => p.adapterId === ownAdapterId)?.supportsFork;

  const openSide = useCallback(() => {
    openSideSessions.add(sessionId);
    setSideOpen(true);
    closeBeside();
  }, [sessionId, closeBeside]);

  const putSideAway = useCallback(() => {
    openSideSessions.delete(sessionId);
    setSideOpen(false);
  }, [sessionId]);

  const closeSide = useCallback(() => {
    putSideAway();
    void ChatSideClose(sessionId).catch(() => undefined);
  }, [sessionId, putSideAway]);

  const hasOwnApproval = approvals.length > 0;
  const hasSideApproval = sideApprovals.length > 0;
  // One pane at a time. A side chat isn't discarded for another: it waits behind it,
  // unless its agent is waiting on the user.
  const besideOpen = !!openTask || !!besideId;
  const sideShown = sideOpen && canBranch && (!besideOpen || hasSideApproval);
  const revealWaitingCard = useCallback(() => {
    if (!hasOwnApproval && !hasSideApproval) return false;
    const targetSide = !hasOwnApproval && hasSideApproval;
    if (targetSide) openSide();
    else setScrollToEndToken((n) => n + 1);
    requestAnimationFrame(() => {
      const root = targetSide
        ? panelRef.current?.querySelector<HTMLElement>('[data-chat="side-panel"]') ?? panelRef.current
        : panelRef.current;
      const card = root?.querySelector<HTMLElement>('[data-chat="approval-card"]');
      card?.scrollIntoView({ block: "nearest" });
      card?.focus({ preventScroll: true });
    });
    return true;
  }, [hasOwnApproval, hasSideApproval, openSide]);

  useEffect(
    () =>
      onApprovalReveal((clickedId) => {
        if (clickedId !== sessionId) return;
        consumeApprovalReveal(sessionId);
        revealWaitingCard();
      }),
    [sessionId, revealWaitingCard]
  );

  useEffect(() => {
    if ((hasOwnApproval || hasSideApproval) && consumeApprovalReveal(sessionId)) {
      revealWaitingCard();
    }
  }, [sessionId, hasOwnApproval, hasSideApproval, revealWaitingCard]);

  // Reset per-session local UI state when switching sessions.
  useEffect(() => {
    let cancelled = false;
    setManager(null);
    setSideOpen(openSideSessions.has(sessionId));
    setHandoff(null);
    setOpenTask(null);

    const refreshManager = () => {
      void SessionManager(sessionId)
        .then((m) => {
          if (cancelled) return;
          setManager(m ? (m as SessionManagerInfo) : null);
        })
        .catch(() => {
          if (!cancelled) setManager(null);
        });
    };
    refreshManager();
    // A job taken over, a member released or an orchestrator deleted changes who owns this session.
    const offBots = EventsOn("bots:changed", refreshManager);
    const offOrchestrators = EventsOn("orchestrators:changed", refreshManager);

    return () => {
      cancelled = true;
      offBots?.();
      offOrchestrators?.();
    };
  }, [sessionId]);

  // Reopen the drawer if a live side chat is already running for this session.
  const sideLive = side.items.length > 0 || side.working;
  useEffect(() => {
    if (!sideLive) return;
    openSideSessions.add(sessionId);
    setSideOpen(true);
  }, [sessionId, sideLive]);

  // Keyboard shortcut toggles the side chat drawer (closing discards it).
  useEffect(() => {
    const onToggle = (ev: Event) => {
      const detail = (ev as CustomEvent<{ sessionId?: string }>).detail;
      if (detail?.sessionId && detail.sessionId !== sessionId) return;
      if (!canBranch) return;
      if (sideShown) {
        closeSide();
      } else {
        openSide();
      }
    };
    window.addEventListener("qterm:toggle-side-chat", onToggle);
    return () => window.removeEventListener("qterm:toggle-side-chat", onToggle);
  }, [sessionId, canBranch, sideShown, openSide, closeSide]);

  // A snippet inserted (not sent) while this chat is in front.
  useEffect(() => {
    const onInsert = (e: Event) => {
      const detail = (e as CustomEvent<ChatInsert>).detail;
      if (detail?.sessionId !== sessionId || !detail.text || !composerRef.current) return;
      // Says to whoever asked that there was a composer to put it in.
      e.preventDefault();
      composerRef.current?.insertText(detail.text, detail.notes);
      composerRef.current?.focus();
    };
    window.addEventListener("qterm:chat-insert", onInsert);
    return () => window.removeEventListener("qterm:chat-insert", onInsert);
  }, [sessionId]);

  const focusPane = useCallback(() => {
    dismissSessionComplete(sessionId);
    const st = uiStore.get();
    const targetPane = paneId ?? st.focusedPaneId;
    const target = focusId ?? sessionId;
    if (st.focusedSessionId === target && st.focusedPaneId === targetPane) return;
    uiStore.set({ focusedPaneId: targetPane, focusedSessionId: target });
    void SetFocusedSession(target);
  }, [paneId, sessionId, focusId]);

  const away = useSessionAway(sessionId);
  const readOnly = !!manager?.readOnly;
  const drop = useChatDrop(composerRef, readOnly);
  // The open task as it runs now (live usage), until it leaves the list.
  const liveTask = useMemo(
    () => (openTask ? (state.backgroundTasks || []).find((t) => t.id === openTask.id) ?? null : null),
    [openTask, state.backgroundTasks]
  );
  // A sub-agent the turn waits on isn't in that list: it runs for as long as its call.
  const taskRuns = useMemo(
    () =>
      !!liveTask ||
      (!!openTask &&
        state.items.some((it) => it.agentId === openTask.id && it.status === "running" && isDelegateTool(it))),
    [liveTask, openTask, state.items]
  );
  const locked = !!manager;
  const dockedPlan = useMemo(() => findDockedPlan(state.items), [state.items]);
  const dockedPlanId = dockedPlan?.item.id ?? null;

  const answerApproval = useCallback(
    async (approvalId: string, resp: ChatApprovalResponse) => {
      try {
        await ChatRespondApproval(sessionId, approvalId, resp);
      } catch (e) {
        // Stale or failed: drop the card rather than leave a dead one up.
        toast.error(String((e as { message?: string })?.message || e || "Could not answer"));
      }
      dismissApproval(approvalId);
    },
    [sessionId, dismissApproval]
  );

  const composerActions = useComposerActions(sessionId);

  // An extension's timeline draws the conversation its own way, without the box.
  const { nextStep: askedNext, dismissNextStep } = useNextStep(
    sessionId,
    state.items,
    state.working || approvals.length > 0
  );
  const nextStep = readOnly || away || chatParts.timeline ? null : askedNext;
  const recommended = nextStep?.actions?.[0]?.label;
  const pickNextStep = useCallback(
    (answer: string) => {
      void composerActions.send(answer, []).catch((e) =>
        toast.error(String((e as { message?: string })?.message || e || "Could not send message"))
      );
    },
    [composerActions]
  );

  const answerSideApproval = useCallback(
    async (approvalId: string, resp: ChatApprovalResponse) => {
      try {
        await ChatSideRespondApproval(sessionId, approvalId, resp);
      } catch (e) {
        toast.error(String((e as { message?: string })?.message || e || "Could not answer"));
      }
      dismissSideApproval(approvalId);
    },
    [sessionId, dismissSideApproval]
  );

  // Answerable on a session the user only watches as well: its agent is
  // stopped on them, and nobody else can say.
  const approvalBanners = (
    <ApprovalKeysContext.Provider value={approvalKeys}>
      {approvals.map((approval) => (
        <ChatApprovalBanner
          key={approval.id}
          approval={approval}
          sessionId={sessionId}
          disabled={!!away}
          onRespond={(resp) => answerApproval(approval.id, resp)}
        />
      ))}
    </ApprovalKeysContext.Provider>
  );

  const handlePermission = useCallback(
    (itemId: string, approved: boolean) => {
      void ChatRespondPermission(sessionId, itemId, approved).catch((e) =>
        toast.error(String((e as { message?: string })?.message || e || "Failed to respond"))
      );
    },
    [sessionId]
  );

  const handleRecovery = useCallback(
    (itemId: string, action: string) => {
      void ChatRespondRecovery(sessionId, itemId, action).catch((e) =>
        toast.error(String((e as { message?: string })?.message || e || "Recovery action failed"))
      );
    },
    [sessionId]
  );

  const handleForm = useCallback(
    (itemId: string, approved: boolean) => {
      void ChatRespondForm(sessionId, itemId, approved).catch((e) =>
        toast.error(String((e as { message?: string })?.message || e || "Failed to respond"))
      );
    },
    [sessionId]
  );

  const handleRunShell = useCallback(
    (command: string) =>
      ChatRunShell(sessionId, command).catch((e) => {
        toast.error(String((e as { message?: string })?.message || e || "Could not run command"));
      }),
    [sessionId]
  );

  // ── Rewind, fork and side chat ──────────────────────────────────────────

  const handleRewind = useCallback(
    async (item: ChatItem) => {
      const confirmed = await confirm({
        title: "Rewind to this message?",
        description:
          "The conversation goes back to just before this message, and everything after it is removed. The message is put back in the box to edit and send again. Until you send, the rewind can be undone.",
        confirmLabel: "Rewind",
        destructive: true,
      });
      if (!confirmed) return;
      // Files are a separate question, asked only when the agent could put some back.
      const files = await ChatRewindPreview(sessionId, item.id).catch(() => 0);
      const restoreFiles =
        files > 0 &&
        (await confirm({
          title: "Also restore files?",
          description: `The agent changed ${files === 1 ? "1 file" : `${files} files`} after this message. Undoing the rewind won't change them again.`,
          confirmLabel: "Restore files",
          cancelLabel: "Keep files",
        }));
      try {
        const result = await ChatRewindToWithFiles(sessionId, item.id, restoreFiles);
        if (result?.text) {
          composerRef.current?.putBack(result.text);
        }
        if (result?.files && !result.files.ok) {
          toast.warning("Conversation rewound, files not restored", {
            description: result.files.error || undefined,
          });
        } else if (result?.files?.ok) {
          const n = result.files.filesChanged || 0;
          toast.success("Conversation and files rewound", {
            description: `${n === 1 ? "1 file" : `${n} files`} put back.`,
          });
        } else {
          toast.success("Conversation rewound");
        }
      } catch (e) {
        toast.error(
          String((e as { message?: string })?.message || e || "Couldn’t rewind the conversation")
        );
      }
    },
    [sessionId]
  );

  const handleUndoRewind = useCallback(async () => {
    try {
      await ChatUndoRewind(sessionId);
      toast.success("Rewind undone");
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Couldn’t undo the rewind"));
    }
  }, [sessionId]);

  const handleFork = useCallback(
    (item: ChatItem) => {
      void forkSessionFrom(sessionId, item.id);
    },
    [sessionId]
  );

  const handleAskSide = useCallback(
    (question: string) => {
      openSide();
      const text = question.trim();
      if (!text) return;
      void ChatSideSend(sessionId, text).catch((e) =>
        toast.error(String((e as { message?: string })?.message || e || "Couldn’t ask the side question"))
      );
    },
    [sessionId, openSide]
  );

  const handleToggleSide = useCallback(() => {
    if (sideShown) closeSide();
    else openSide();
  }, [sideShown, closeSide, openSide]);

  const availableModels = modelsSnap?.models || [];
  const availableProviders = modelsSnap?.providers || [];
  const machineId = useUI((s) => machineOfPath(s.sessions.find((x) => x.id === sessionId)?.cwd));
  const agents = useChatAgents(ownAdapterId, locked, machineId);
  // Any chat of the user's own can lead a team, if its agent can.
  const ownedByOther = useSessionViewLocked(sessionId);
  const canOrchestrate = !ownedByOther && !machineId && !!agents.find((a) => a.id === answeringId)?.appTools;
  const handleOrchestrate = useCallback(
    (goal: string) => {
      void PromoteToOrchestrator(sessionId, goal)
        .then((o) => {
          void refreshOrchestrators();
          if (o?.id) openOrchestratorView(o.id, o.projectId || "");
        })
        .catch((e) =>
          toast.error(String((e as { message?: string })?.message || e || "Could not start an orchestrator"))
        );
    },
    [sessionId]
  );
  const userHistory = useMemo(() => typedMessages(state.items), [state.items]);

  const nextAgent = state.nextAgent;
  const ownName = ownAdapterId
    ? availableProviders.find((p) => p.adapterId === ownAdapterId)?.name || providerLabel(ownAdapterId)
    : undefined;
  const nextName = nextAgent && (availableProviders.find((p) => p.adapterId === nextAgent)?.name || providerLabel(nextAgent));
  const nextModel = availableModels.find((m) => m.id === state.model)?.label || state.model;

  const hasDoodle = useDoodle() !== null;
  const doodle = doodlePlace({
    started: !isChatUnstarted(state),
    boxHasCompany:
      !!dockedPlan ||
      approvals.length > 0 ||
      !!state.canUndoRewind ||
      locked ||
      !!ownBot ||
      !!chatParts.timeline,
  });

  const awayBar = away ? (
    <MachineAwayBar
      machine={away}
      note={state.working ? "The agent may still be working there." : undefined}
      className="mb-2"
    />
  ) : null;

  const composerBlock = (
    <div className={cn(FOOT, SHORT, "flex flex-col")}>
      {/* In a short panel this scrolls, not the box, which stays in reach. */}
      <div className="min-h-0 [@container_chat-panel_(height<560px)]:overflow-y-auto">
        {locked ? (
          <ManagedBar manager={manager!} sessionId={sessionId} note="You can still message or stop it." className="mb-2" />
        ) : null}
        {dockedPlan ? (
          <ChatPlanCard
            key={dockedPlan.item.id}
            item={dockedPlan.item}
            steps={dockedPlan.steps}
            docked
            live={state.working}
            className="mb-2"
          />
        ) : null}
        {approvalBanners}
        {awayBar}
        {nextAgent ? null : <LimitResumeBar sessionId={sessionId} readOnly={!!away} />}
        <ApprovalKeysContext.Provider value={approvalKeys}>
          <DelegatesBar sessionId={sessionId} openId={besideId} onOpen={openStarted} />
        </ApprovalKeysContext.Provider>
        {state.canUndoRewind && !locked && !away ? (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-card/60 px-3 py-1.5 text-sm text-muted-foreground">
            <span>Conversation rewound.</span>
            <button
              type="button"
              onClick={() => void handleUndoRewind()}
              disabled={state.working || approvals.length > 0}
              className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-foreground transition-colors focus-ring hover:bg-hover disabled:opacity-50 disabled:hover:bg-transparent"
            >
              <Undo2 className="size-3.5" />
              Undo rewind
            </button>
          </div>
        ) : null}
      </div>
      <div ref={boxRef} onKeyDownCapture={onBoxKey} className="shrink-0">
        <ChatComposer
          composerRef={composerRef}
          onEmptyChange={setBoxEmpty}
          sessionKey={sessionId}
          projectId={sessionProjectId}
          adapterId={answeringId}
          disabled={readOnly}
          away={away?.name}
          modeLocked={locked}
          working={state.working}
          waiting={approvals.length > 0}
          queued={state.queued || []}
          steers={state.steers}
          midTurn={state.midTurn}
          backgroundWork={!!state.backgroundTasks?.length}
          attachments
          glow
          doodle={loaded ? doodle : undefined}
          toolbarActions={
            !readOnly && !away ? (
              <ExtensionComposerActions sessionId={sessionId} getText={() => composerRef.current?.getText() ?? ""} />
            ) : null
          }
          suggestion={state.suggestion}
          activity={state.activity}
          commands={commands}
          userHistory={userHistory}
          permissionMode={state.permissionMode}
          model={state.model || modelsSnap?.currentModel}
          effort={state.effort || modelsSnap?.currentEffort}
          boosts={state.boosts}
          models={availableModels}
          agents={agents}
          contextUsed={state.contextUsed}
          contextMax={state.contextMax}
          sideOpen={sideShown}
          onPermissionMode={(mode) => {
            const agentModes = agents.find((a) => a.id === answeringId)?.permissionModes;
            const curModel = availableModels.find((m) => m.id === (state.model || modelsSnap?.currentModel));
            const effective = modeInForce(mode, agentModes, curModel);
            const settle = optimisticChoice({ permissionMode: effective });
            void ChatSetPermissionMode(sessionId, mode).then(
              (next) => settle(next as unknown as Partial<typeof state>),
              (e) => {
                settle();
                toast.error(String((e as { message?: string })?.message || e || "Could not change mode"));
              }
            );
          }}
          onModel={(model) => {
            const pickedModel = availableModels.find((m) => m.id === model);
            const agentModes = agents.find((a) => a.id === answeringId)?.permissionModes;
            const nextEffort = pickedModel
              ? pickedModel.efforts?.length
                ? (state.effort ? nearestEffort(state.effort, pickedModel.efforts) : undefined) ??
                  pickedModel.defaultEffort ??
                  ""
                : ""
              : state.effort;
            const nextMode = modeInForce(state.permissionMode, agentModes, pickedModel);
            const settle = optimisticChoice({ model, effort: nextEffort, permissionMode: nextMode });
            void ChatSetModel(sessionId, model).then(
              (next) => settle(next as unknown as Partial<typeof state>),
              (e) => {
                settle();
                toast.error(String((e as { message?: string })?.message || e || "Could not change model"));
              }
            );
          }}
          onEffort={(effort) => {
            const settle = optimisticChoice({ effort });
            void ChatSetEffort(sessionId, effort).then(
              (next) => settle(next as unknown as Partial<typeof state>),
              (e) => {
                settle();
                toast.error(
                  String((e as { message?: string })?.message || e || "Could not change reasoning effort")
                );
              }
            );
          }}
          onBoosts={(boosts) => {
            const settle = optimisticChoice({ boosts });
            void ChatSetBoosts(sessionId, boosts).then(
              (next) => settle(next as unknown as Partial<typeof state>),
              (e) => {
                settle();
                toast.error(errorMessage(e, "Could not change that"));
              }
            );
          }}
          onPickAgent={(pick) => {
            rememberSessionAgent(pick.adapterId);
            const targetProvider = availableProviders.find((p) => p.adapterId === pick.adapterId);
            const targetModels = targetProvider?.models ?? [];
            const pickedModel = targetModels.find((m) => m.id === pick.model) ?? targetModels[0];
            const targetModes = agents.find((a) => a.id === pick.adapterId)?.permissionModes;
            const nextMode = modeInForce(state.permissionMode, targetModes, pickedModel);
            const returning = pick.adapterId === ownAdapterId;
            const settle = optimisticChoice(
              {
                model: pick.model ?? "",
                effort: pick.effort ?? "",
                permissionMode: nextMode,
                ...(returning
                  ? { nextAgent: undefined }
                  : !isChatUnstarted(state)
                    ? { nextAgent: pick.adapterId }
                    : {}),
              },
              targetProvider ? { adapterId: pick.adapterId, models: targetModels } : undefined
            );
            void ChatSwitchAdapter(sessionId, pick.adapterId, pick.model ?? "", pick.effort ?? "").then(
              (snap) => settle(undefined, snap as unknown as typeof modelsSnap),
              (e) => {
                settle();
                toast.error(errorMessage(e, "Could not switch agents"));
              }
            );
          }}
          onToggleSide={canBranch && (!away || sideShown) ? handleToggleSide : undefined}
          onSideChat={canBranch ? handleAskSide : undefined}
          onOrchestrate={canOrchestrate ? handleOrchestrate : undefined}
          onSend={composerActions.send}
          onSendRecommended={recommended ? () => pickNextStep(recommended) : undefined}
          onSendQueuedNow={composerActions.sendQueuedNow}
          onReorderQueued={composerActions.reorderQueue}
          onGroupQueued={composerActions.groupQueued}
          onRemoveQueued={composerActions.removeQueued}
          onTakeQueued={composerActions.takeQueued}
          onRetract={composerActions.retract}
          onInterrupt={() => {
            void ChatInterrupt(sessionId).catch((e) =>
              toast.error(String((e as { message?: string })?.message || e || "Could not interrupt"))
            );
          }}
        />
      </div>
    </div>
  );

  const orbColor = useUI((s) => {
    const sess = s.sessions.find((x) => x.id === sessionId);
    if (!sess || isUnbound(sess.projectId)) return undefined;
    const proj = s.projects.find((p) => p.id === sess.projectId);
    return proj?.color ? projectAccent(proj.color) : undefined;
  });

  return (
    <div
      ref={panelRef}
      data-chat="panel"
      data-session-id={sessionId}
      className="relative flex h-full min-h-0 w-full bg-chat [container:chat-panel/size]"
      style={orbColor ? ({ "--chat-orb-color": orbColor } as CSSProperties) : undefined}
      onMouseDown={focusPane}
      {...drop.handlers}
    >
      <div className="relative flex min-w-0 flex-1 flex-col">
        {drop.dragging ? (
          <div className="pointer-events-none absolute inset-3 z-30 flex items-center justify-center rounded-xl border-2 border-dashed border-primary/60 bg-background/85 backdrop-blur-xs">
            <div className="flex items-center gap-2 rounded-full border border-border/70 bg-popover px-4 py-2 text-sm font-medium text-foreground shadow-md">
              <Paperclip className="size-4 text-primary" />
              <span>Drop to attach</span>
            </div>
          </div>
        ) : null}

        <div className="relative flex min-h-0 flex-1 flex-col">
          <ChatTimeline
            sessionId={sessionId}
            paneId={paneId}
            state={state}
            approvals={approvals}
            loaded={loaded}
            readOnly={readOnly}
            outOfReach={!!away}
            adapterId={ownAdapterId}
            models={availableModels}
            upNext={
              nextAgent ? (
                <HandoffDivider
                  pending
                  fromId={ownAdapterId || undefined}
                  fromName={ownName}
                  agentId={nextAgent}
                  agentName={nextName || nextAgent}
                  model={nextModel}
                  onEdit={
                    readOnly
                      ? undefined
                      : () =>
                          setHandoff({
                            fromAdapterId: ownAdapterId,
                            toAdapterId: nextAgent,
                            toProviderName: nextName || nextAgent,
                            modelLabel: nextModel || "",
                          })
                  }
                />
              ) : null
            }
            hiddenItemId={dockedPlanId}
            botChat={!!ownBot}
            bot={ownBot}
            underDoodle={hasDoodle && doodle === "over"}
            extensionBlocks={chatParts.blocks}
            commands={commands}
            onPermission={handlePermission}
            onRecovery={handleRecovery}
            onForm={handleForm}
            onRunShell={handleRunShell}
            nextStep={nextStep}
            onPickNextStep={pickNextStep}
            onDismissNextStep={dismissNextStep}
            onRewind={canBranch && !locked && !away ? handleRewind : undefined}
            onFork={canBranch && !away ? handleFork : undefined}
            onOpenTask={setOpenTask}
            onOpenStarted={openStarted}
            scrollToEndToken={scrollToEndToken}
          />
          <ExtensionChatTimeline sessionId={sessionId} />
        </div>

        {ownBot ? (
          <BotJobsPanel botId={ownBot.id} botName={ownBot.name} openWorkerId={besideId} onOpenWorker={openStarted} />
        ) : null}
        {locked && readOnly ? (
          <div className={cn(FOOT, SHORT, "space-y-2 [@container_chat-panel_(height<560px)]:overflow-y-auto")}>
            {dockedPlan ? (
              <ChatPlanCard
                key={dockedPlan.item.id}
                item={dockedPlan.item}
                steps={dockedPlan.steps}
                docked
                live={state.working}
              />
            ) : null}
            {approvalBanners}
            {awayBar}
            <LimitResumeBar sessionId={sessionId} readOnly />
            <ManagedBar manager={manager!} sessionId={sessionId} />
          </div>
        ) : (
          composerBlock
        )}
      </div>

      {besideOpen || sideShown ? (
        <div
          aria-hidden
          onClick={sideShown ? putSideAway : closeBeside}
          className="absolute inset-0 z-30 bg-scrim/40 @2xl/chat-panel:hidden"
        />
      ) : null}
      {sideShown ? null : openTask ? (
        <ChatTaskPane
          sessionId={sessionId}
          task={liveTask ?? openTask}
          running={taskRuns}
          readOnly={readOnly || !!away || !liveTask}
          onClose={() => setOpenTask(null)}
        />
      ) : besideId && besideIsWorker ? (
        <BotWorkerPane sessionId={besideId} onClose={() => setBesideId(null)} />
      ) : besideId ? (
        <StartedSessionPane sessionId={besideId} onClose={() => setBesideId(null)} />
      ) : null}

      <ChatSidePanel
        open={sideShown}
        sessionId={sessionId}
        state={side}
        approvals={sideApprovals}
        readOnly={readOnly || !!away}
        onClose={closeSide}
        onSend={(text) => ChatSideSend(sessionId, text)}
        onInterrupt={() => {
          void ChatSideInterrupt(sessionId).catch(() => undefined);
        }}
        onRespondApproval={answerSideApproval}
      />

      <ChatProviderHandoffDialog
        sessionId={sessionId}
        target={nextAgent ? handoff : null}
        onClose={() => setHandoff(null)}
        onSave={async (brief) => {
          await ChatSetHandoffBrief(sessionId, brief).catch((e) => {
            toast.error(errorMessage(e, "Could not save the hand-off"));
            throw e;
          });
          setHandoff(null);
        }}
      />
    </div>
  );
}
