import { useCallback, useEffect, useMemo, useState } from "react";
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
  useExtensionChatParts,
} from "@/features/extensions";
import { dismissSessionComplete } from "@/lib/sessionAnim";
import { focusSession } from "@/lib/sessions";
import { uiStore, useUI } from "@/store/ui";
import { ChatApprovalBanner } from "./ChatApprovalBanner";
import { ChatComposer } from "./ChatComposer";
import { ChatPlanCard } from "./ChatPlanCard";
import { ChatSidePanel } from "./ChatSidePanel";
import { ChatTimeline } from "./ChatTimeline";
import { findDockedPlan } from "./planSteps";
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
  const sessionAdapterId = useUI(
    (s) => s.sessions.find((x) => x.id === sessionId)?.adapterId || s.sessionAgents[sessionId] || ""
  );
  const [manager, setManager] = useState<SessionManagerInfo | null>(null);
  const [modes, setModes] = useState<ChatModeOption[]>(FALLBACK_MODES);
  const [sideOpen, setSideOpen] = useState(false);

  // Reset per-session local UI state when switching sessions.
  useEffect(() => {
    let cancelled = false;
    setManager(null);
    setSideOpen(false);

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
      // A send the agent couldn't take resolves and shows as a recovery card;
      // only a refused send (a managed session) rejects here.
      await ChatSend(sessionId, text);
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
        {chatParts.timeline ? (
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
            <ExtensionChatTimeline
              extensionId={chatParts.timeline.extensionId}
              entry={chatParts.timeline.entry}
              title={chatParts.timeline.title}
            />
          </div>
        ) : (
          <ChatTimeline
            sessionId={sessionId}
            paneId={paneId}
            state={state}
            loaded={loaded}
            readOnly={readOnly}
            adapterId={activeAdapterId}
            hiddenItemId={dockedPlanId}
            messageActions={chatParts.messageActions}
            extensionBlocks={chatParts.blocks}
            onPermission={handlePermission}
            onRecovery={handleRecovery}
            onForm={handleForm}
            onRunShell={handleRunShell}
          />
        )}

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
