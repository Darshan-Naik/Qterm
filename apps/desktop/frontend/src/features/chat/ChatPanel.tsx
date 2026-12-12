import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown } from "lucide-react";
import { toast } from "sonner";
import {
  ChatAnswerApproval,
  ChatHandOffAdapter,
  ChatInterrupt,
  ChatPermissionModes,
  ChatProposeSideChange,
  ChatRespondForm,
  ChatRespondPermission,
  ChatRespondRecovery,
  ChatRetry,
  ChatRunShell,
  ChatSend,
  ChatSetEffort,
  ChatSetModel,
  ChatSetPermissionMode,
  ChatSideSend,
  SessionManager,
  SetFocusedSession,
} from "../../../wailsjs/go/main/App";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { ManagedBar } from "@/features/managed";
import {
  ExtensionChatTimeline,
  ExtensionComposerActions,
  ExtensionMessageActions,
  useExtensionChatParts,
} from "@/features/extensions";
import { AgentIcon, agentLabel } from "@/features/sidebar/AgentIcon";
import { dismissSessionComplete } from "@/lib/sessionAnim";
import { focusSession } from "@/lib/sessions";
import { uiStore, useUI } from "@/store/ui";
import { ChatApprovalBanner } from "./ChatApprovalBanner";
import { ChatComposer } from "./ChatComposer";
import { ChatItemView } from "./ChatItemView";
import { ChatPlanCard } from "./ChatPlanCard";
import { ChatSidePanel } from "./ChatSidePanel";
import { ChatStepGroup } from "./ChatStepGroup";
import { isErrorNotice } from "./chatItemTone";
import { findDockedPlan, isPlanLikeItem } from "./planSteps";
import { useChatSession } from "./useChatSession";
import type { ChatItem, ChatModeOption, SessionManagerInfo } from "./types";

const FALLBACK_MODES: ChatModeOption[] = [
  { id: "ask", label: "Ask first", hint: "Asks before editing files or running commands" },
  {
    id: "accept-edits",
    label: "Auto-edit",
    hint: "Edits files without asking; still asks before commands and background work",
  },
  {
    id: "auto",
    label: "Auto",
    hint: "The agent's own safety check decides each action and asks only when unsure",
  },
  {
    id: "full-access",
    label: "Full access",
    hint: "Never asks: edits, commands, and background work all run unprompted",
  },
  { id: "plan", label: "Plan only", hint: "Reads and plans; changes nothing" },
];

function formatElapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem ? `${m}m ${rem}s` : `${m}m`;
}

function formatActivity(activity?: string): string {
  if (!activity) return "Working…";
  switch (activity) {
    case "thinking":
      return "Thinking…";
    case "editing":
      return "Editing files…";
    case "tool_use":
      return "Running a tool…";
    case "running":
      return "Running a command…";
    default: {
      const cleaned = activity.replaceAll("_", " ").trim();
      return cleaned ? `${cleaned.charAt(0).toUpperCase() + cleaned.slice(1)}…` : "Working…";
    }
  }
}

/** Keep the live tail mounted; grow upward on demand for long chats. */
const CHAT_MOUNT_TAIL = 80;

type DisplayEntry =
  | { kind: "item"; item: ChatItem }
  | { kind: "steps"; key: string; items: ChatItem[]; live: boolean };

function groupTimelineItems(items: ChatItem[], working: boolean): DisplayEntry[] {
  const out: DisplayEntry[] = [];
  let buf: ChatItem[] = [];

  const flush = (isTail: boolean) => {
    if (buf.length === 0) return;
    if (buf.length === 1 && buf[0].kind === "thinking") {
      out.push({ kind: "item", item: buf[0] });
    } else {
      out.push({
        kind: "steps",
        key: `steps-${buf[0].id}`,
        items: buf,
        live: isTail && working,
      });
    }
    buf = [];
  };

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if ((it.kind === "tool" && !isPlanLikeItem(it)) || it.kind === "thinking") {
      buf.push(it);
      continue;
    }
    flush(false);
    out.push({ kind: "item", item: it });
  }
  flush(true);
  return out;
}

export function ChatPanel({
  sessionId,
  paneId,
}: {
  sessionId: string;
  paneId?: string;
}) {
  const { state, side, commands, approvals, modelsSnap, dismissApproval, loaded } =
    useChatSession(sessionId);
  const chatParts = useExtensionChatParts();
  const sessionCwd = useUI((s) => s.sessions.find((x) => x.id === sessionId)?.cwd || "");
  const sessionAdapterId = useUI(
    (s) => s.sessions.find((x) => x.id === sessionId)?.adapterId || s.sessionAgents[sessionId] || ""
  );
  const [manager, setManager] = useState<SessionManagerInfo | null>(null);
  const [modes, setModes] = useState<ChatModeOption[]>(FALLBACK_MODES);
  const [sideOpen, setSideOpen] = useState(false);
  const [mountTail, setMountTail] = useState(CHAT_MOUNT_TAIL);
  const [pinnedToBottom, setPinnedToBottom] = useState(true);
  const [workingSince, setWorkingSince] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const scrollRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const itemsRef = useRef(state.items);
  itemsRef.current = state.items;

  // Reset per-session local UI state when switching sessions.
  useEffect(() => {
    let cancelled = false;
    setManager(null);
    setSideOpen(false);
    setMountTail(CHAT_MOUNT_TAIL);
    setPinnedToBottom(true);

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
    // A job taken over, a member released or a team deleted changes who owns this session.
    const offBots = EventsOn("bots:changed", refreshManager);
    const offTeams = EventsOn("teams:changed", refreshManager);

    const onToggle = (ev: Event) => {
      const detail = (ev as CustomEvent<{ sessionId?: string }>).detail;
      if (detail?.sessionId && detail.sessionId !== sessionId) return;
      setSideOpen((v) => !v);
    };
    window.addEventListener("qterm:toggle-side-chat", onToggle);
    return () => {
      cancelled = true;
      offBots?.();
      offTeams?.();
      window.removeEventListener("qterm:toggle-side-chat", onToggle);
    };
  }, [sessionId]);

  useEffect(() => {
    let cancelled = false;
    void ChatPermissionModes()
      .then((modeList) => {
        if (cancelled) return;
        if (Array.isArray(modeList) && modeList.length) setModes(modeList as ChatModeOption[]);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  // Track elapsed working time cleanly (1s tick only while working).
  useEffect(() => {
    if (!state.working) {
      setWorkingSince(null);
      return;
    }
    const started = Date.now();
    setWorkingSince(started);
    setNow(started);
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [state.working, sessionId]);

  // Track streaming tail text length so pinned auto-scroll follows tokens smoothly.
  const lastItem = state.items[state.items.length - 1];
  const tailSig = `${state.items.length}:${lastItem?.id || ""}:${lastItem?.text?.length || 0}:${lastItem?.result?.length || 0}:${state.working ? 1 : 0}`;

  useEffect(() => {
    if (!pinnedToBottom) return;
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [tailSig, pinnedToBottom, approvals.length]);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 56;
    setPinnedToBottom(atBottom);
  }, []);

  const jumpToBottom = useCallback(() => {
    setPinnedToBottom(true);
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, []);

  const focusPane = useCallback(() => {
    dismissSessionComplete(sessionId);
    const st = uiStore.get();
    const targetPane = paneId ?? st.focusedPaneId;
    if (st.focusedSessionId === sessionId && st.focusedPaneId === targetPane) return;
    uiStore.set({ focusedPaneId: targetPane, focusedSessionId: sessionId });
    void SetFocusedSession(sessionId);
  }, [paneId, sessionId]);

  const readOnly = !!manager?.readOnly;
  const locked = !!manager;
  const dockedPlan = useMemo(() => findDockedPlan(state.items), [state.items]);
  const dockedPlanId = dockedPlan?.item.id ?? null;
  const hiddenCount = Math.max(0, state.items.length - mountTail);
  const visibleItems = useMemo(() => {
    const sliced = hiddenCount > 0 ? state.items.slice(hiddenCount) : state.items;
    return dockedPlanId ? sliced.filter((i) => i.id !== dockedPlanId) : sliced;
  }, [state.items, hiddenCount, dockedPlanId]);
  const entries = useMemo(
    () => groupTimelineItems(visibleItems, state.working),
    [visibleItems, state.working]
  );

  // A failed turn already shows as a card in the timeline; the banner is only for
  // errors nothing else shows.
  const showStateError = useMemo(() => {
    if (!state.error) return false;
    const tail = state.items.slice(-3);
    return !tail.some((i) => i.kind === "error" || i.kind === "recovery" || isErrorNotice(i));
  }, [state.error, state.items]);

  const answerApproval = useCallback(
    async (approvalId: string, decision: string, answers?: Record<string, string>) => {
      try {
        await ChatAnswerApproval(sessionId, approvalId, decision, answers || {});
      } catch (e) {
        // Stale or failed: drop the card rather than leave a dead one up.
        toast.error(String((e as { message?: string })?.message || e || "Could not answer"));
      }
      dismissApproval(approvalId);
    },
    [sessionId, dismissApproval]
  );

  const sendPrompt = useCallback(
    async (text: string) => {
      setPinnedToBottom(true);
      const before = new Set(itemsRef.current.map((i) => i.id));
      try {
        await ChatSend(sessionId, text);
      } catch (e) {
        // A turn that failed after it was accepted lands as a recovery card; show it once.
        await new Promise((r) => window.setTimeout(r, 150));
        const carded = itemsRef.current.some((i) => i.kind === "recovery" && !before.has(i.id));
        if (!carded) throw e;
      }
    },
    [sessionId]
  );

  const approvalBanners = approvals.map((approval) => (
    <ChatApprovalBanner
      key={approval.id}
      approval={approval}
      disabled={readOnly}
      onAnswer={(decision, answers) => answerApproval(approval.id, decision, answers)}
    />
  ));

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

  const handleRetry = useCallback(() => {
    setPinnedToBottom(true);
    void ChatRetry(sessionId).catch((e) =>
      toast.error(String((e as { message?: string })?.message || e || "Could not retry"))
    );
  }, [sessionId]);

  const handleRunShell = useCallback(
    (command: string) =>
      ChatRunShell(sessionId, command).catch((e) => {
        toast.error(String((e as { message?: string })?.message || e || "Could not run command"));
      }),
    [sessionId]
  );

  const proposeFromSide = useCallback(
    async (item: ChatItem) => {
      const prompt = (item.text || item.summary || "").trim();
      if (!prompt) return;
      await ChatProposeSideChange(sessionId, item.summary || prompt.slice(0, 120), prompt);
      setSideOpen(true);
    },
    [sessionId]
  );

  const activeAdapterId = modelsSnap?.adapterId || sessionAdapterId;
  const availableModels = modelsSnap?.models || [];
  const availableProviders = modelsSnap?.providers || [];
  const userHistory = useMemo(
    () =>
      state.items
        .filter((it) => it.kind === "user" && it.text?.trim())
        .map((it) => it.text!.trim()),
    [state.items]
  );

  const handleSwitchProvider = useCallback(
    (targetAdapterId: string, targetModelId: string) => {
      void ChatHandOffAdapter(sessionId, targetAdapterId, targetModelId)
        .then((created) => {
          if (created?.id) {
            void focusSession(created.id);
          }
        })
        .catch((e) =>
          toast.error(
            String((e as { message?: string })?.message || e || "Could not switch provider")
          )
        );
    },
    [sessionId]
  );

  const composerBlock = (
    <div className="mx-auto w-full max-w-5xl px-6 pb-5 pt-1">
      {dockedPlan ? (
        <ChatPlanCard
          key={dockedPlan.item.id}
          item={dockedPlan.item}
          steps={dockedPlan.steps}
          docked
          className="mb-2"
        />
      ) : null}
      {approvalBanners}
      {!readOnly ? <ExtensionComposerActions actions={chatParts.composerActions} /> : null}
      <ChatComposer
        sessionKey={sessionId}
        adapterId={activeAdapterId}
        disabled={readOnly}
        modeLocked={locked}
        working={state.working}
        canRetry={state.canRetry}
        suggestion={state.suggestion}
        activity={state.activity}
        commands={commands}
        userHistory={userHistory}
        permissionMode={state.permissionMode}
        model={state.model || modelsSnap?.currentModel}
        effort={state.effort || modelsSnap?.currentEffort}
        modes={modes}
        models={availableModels}
        providers={availableProviders}
        contextUsed={state.contextUsed}
        contextMax={state.contextMax}
        sideOpen={sideOpen}
        onPermissionMode={(mode) => {
          void ChatSetPermissionMode(sessionId, mode).catch((e) =>
            toast.error(String((e as { message?: string })?.message || e || "Could not change mode"))
          );
        }}
        onModel={(model) => {
          void ChatSetModel(sessionId, model).catch((e) =>
            toast.error(String((e as { message?: string })?.message || e || "Could not change model"))
          );
        }}
        onEffort={(effort) => {
          void ChatSetEffort(sessionId, effort).catch((e) =>
            toast.error(
              String((e as { message?: string })?.message || e || "Could not change reasoning effort")
            )
          );
        }}
        onSwitchProvider={handleSwitchProvider}
        onToggleSide={() => setSideOpen((v) => !v)}
        onSend={sendPrompt}
        onInterrupt={() => {
          void ChatInterrupt(sessionId).catch((e) =>
            toast.error(String((e as { message?: string })?.message || e || "Could not interrupt"))
          );
        }}
        onRetry={handleRetry}
      />
    </div>
  );

  return (
    <div
      className="flex h-full min-h-0 w-full bg-panel"
      onMouseDown={focusPane}
    >
      <div className="relative flex min-w-0 flex-1 flex-col">
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className="relative min-h-0 flex-1 overflow-y-auto"
        >
          {chatParts.timeline ? (
            <div className="h-full px-6 py-4">
              <ExtensionChatTimeline
                extensionId={chatParts.timeline.extensionId}
                entry={chatParts.timeline.entry}
                title={chatParts.timeline.title}
              />
            </div>
          ) : !loaded && state.items.length === 0 ? (
            <div className="flex h-full items-center justify-center px-6 py-10">
              <span className="text-[12.5px] text-muted-foreground/70">Loading…</span>
            </div>
          ) : state.items.length === 0 && !state.error ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 px-6 py-10 text-center">
              {activeAdapterId ? (
                <div className="flex items-center gap-1.5 rounded-full border border-border/60 bg-card/60 px-2.5 py-1 text-[11.5px] text-muted-foreground">
                  <AgentIcon agent={activeAdapterId} className="size-3.5" />
                  <span>{agentLabel(activeAdapterId)}</span>
                </div>
              ) : null}
              <p className="text-[14px] font-medium text-foreground/90">
                What should the agent work on?
              </p>
              {sessionCwd ? (
                <p className="max-w-md truncate text-[12.5px] text-muted-foreground">
                  It works in <span className="font-mono text-[12px] text-foreground/80">{sessionCwd}</span>
                </p>
              ) : null}
            </div>
          ) : (
            <div className="mx-auto w-full max-w-5xl space-y-2.5 px-8 py-6">
              {hiddenCount > 0 ? (
                <button
                  type="button"
                  className="w-full rounded-lg border border-border/60 px-3 py-1.5 text-[11.5px] text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
                  onClick={() => setMountTail((n) => n + CHAT_MOUNT_TAIL)}
                >
                  Show {Math.min(CHAT_MOUNT_TAIL, hiddenCount)} earlier
                  {hiddenCount > CHAT_MOUNT_TAIL ? ` (${hiddenCount} hidden)` : ""}
                </button>
              ) : null}

              {entries.map((entry) => {
                if (entry.kind === "steps") {
                  return (
                    <ChatStepGroup
                      key={entry.key}
                      items={entry.items}
                      live={entry.live}
                      disabled={readOnly}
                      onRunShell={handleRunShell}
                    />
                  );
                }
                const item = entry.item;
                return (
                  <div key={item.id}>
                    <ChatItemView
                      item={item}
                      disabled={readOnly}
                      onPermission={handlePermission}
                      onRecovery={handleRecovery}
                      onForm={handleForm}
                      onRunShell={handleRunShell}
                      onRetry={readOnly ? undefined : handleRetry}
                    />
                    {!readOnly ? (
                      <ExtensionMessageActions
                        actions={chatParts.messageActions}
                        role={item.kind === "user" ? "user" : "assistant"}
                      />
                    ) : null}
                  </div>
                );
              })}

              {state.working ? (
                <div className="mt-2 flex items-center gap-2 text-[12.5px] text-muted-foreground">
                  <span className="relative flex size-2.5 shrink-0 items-center justify-center">
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary/50" />
                    <span className="relative inline-flex size-2 rounded-full bg-primary" />
                  </span>
                  <span className="min-w-0 truncate text-foreground/85">
                    {formatActivity(state.activity)}
                  </span>
                  {workingSince && now - workingSince >= 1000 ? (
                    <span className="shrink-0 tabular-nums text-muted-foreground/80">
                      {formatElapsed(now - workingSince)}
                    </span>
                  ) : null}
                </div>
              ) : null}

              {showStateError ? (
                <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-[12.5px] break-words text-destructive">
                  {state.error}
                </div>
              ) : null}
              <div ref={bottomRef} />
            </div>
          )}
        </div>

        {!pinnedToBottom && state.items.length > 0 ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-[130px] z-20 flex justify-center">
            <button
              type="button"
              onClick={jumpToBottom}
              className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-border/70 bg-popover/95 px-3 py-1 text-[11.5px] font-medium text-foreground shadow-md backdrop-blur transition-colors hover:bg-accent"
            >
              <ArrowDown className="size-3.5" />
              <span>Jump to latest</span>
            </button>
          </div>
        ) : null}

        {locked && readOnly ? (
          <div className="mx-auto w-full max-w-5xl space-y-2 px-6 pb-5 pt-1">
            {dockedPlan ? (
              <ChatPlanCard
                key={dockedPlan.item.id}
                item={dockedPlan.item}
                steps={dockedPlan.steps}
                docked
              />
            ) : null}
            {approvalBanners}
            <ManagedBar manager={manager!} sessionId={sessionId} />
          </div>
        ) : locked && !readOnly ? (
          <div className="space-y-2">
            <div className="mx-auto w-full max-w-5xl px-6">
              <ManagedBar
                manager={manager!}
                sessionId={sessionId}
                note="You can still message or stop it."
              />
            </div>
            {composerBlock}
          </div>
        ) : (
          composerBlock
        )}
      </div>

      <ChatSidePanel
        open={sideOpen}
        sessionKey={`side:${sessionId}`}
        state={side}
        disabled={readOnly}
        onClose={() => setSideOpen(false)}
        onSend={(text) => ChatSideSend(sessionId, text)}
        onInterrupt={() => {
          void ChatInterrupt(sessionId).catch(() => undefined);
        }}
        onPropose={proposeFromSide}
      />
    </div>
  );
}
