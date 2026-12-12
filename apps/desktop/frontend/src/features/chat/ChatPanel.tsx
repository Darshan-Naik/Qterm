import { useEffect, useRef, useState } from "react";
import { ArrowRightLeft, GitFork } from "lucide-react";
import {
  ChatInterrupt,
  ChatModels,
  ChatPermissionModes,
  ChatProposeSideChange,
  ChatRespondForm,
  ChatRespondPermission,
  ChatRespondRecovery,
  ChatRetry,
  ChatRunShell,
  ChatSend,
  ChatSetModel,
  ChatSetPermissionMode,
  ChatSideSend,
  SessionManager,
} from "../../../wailsjs/go/main/App";
import { ManagedBar } from "@/features/managed";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { forkSession, openHandoffTray } from "@/lib/sessionArchive";
import {
  ExtensionChatTimeline,
  ExtensionComposerActions,
  ExtensionMessageActions,
  useExtensionChatParts,
} from "@/features/extensions";
import { ChatComposer } from "./ChatComposer";
import { ChatItemView } from "./ChatItemView";
import { ChatSidePanel } from "./ChatSidePanel";
import { ChatToolbar } from "./ChatToolbar";
import { useChatSession } from "./useChatSession";
import type { ChatItem, ChatModeOption, ChatModelOption, SessionManagerInfo } from "./types";

const FALLBACK_MODES: ChatModeOption[] = [
  { id: "ask", label: "Ask" },
  { id: "accept-edits", label: "Accept edits" },
  { id: "plan", label: "Plan" },
  { id: "auto", label: "Auto" },
  { id: "full-access", label: "Full access" },
];

const FALLBACK_MODELS: ChatModelOption[] = [
  { id: "", label: "Default" },
  { id: "sonnet", label: "Sonnet" },
  { id: "opus", label: "Opus" },
  { id: "haiku", label: "Haiku" },
];

/** Keep the live tail mounted; grow upward on demand for long chats. */
const CHAT_MOUNT_TAIL = 80;

export function ChatPanel({ sessionId }: { sessionId: string }) {
  const { state, side } = useChatSession(sessionId);
  const chatParts = useExtensionChatParts();
  const [manager, setManager] = useState<SessionManagerInfo | null>(null);
  const [modes, setModes] = useState<ChatModeOption[]>(FALLBACK_MODES);
  const [models, setModels] = useState<ChatModelOption[]>(FALLBACK_MODELS);
  const [sideOpen, setSideOpen] = useState(false);
  const [mountTail, setMountTail] = useState(CHAT_MOUNT_TAIL);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    void SessionManager(sessionId).then((m) => {
      if (cancelled) return;
      setManager(m ? (m as SessionManagerInfo) : null);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([ChatPermissionModes(), ChatModels()]).then(([modeList, modelList]) => {
      if (cancelled) return;
      if (Array.isArray(modeList) && modeList.length) setModes(modeList as ChatModeOption[]);
      if (Array.isArray(modelList) && modelList.length) setModels(modelList as ChatModelOption[]);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [state.items.length, state.working, state.activity]);

  useEffect(() => {
    setMountTail(CHAT_MOUNT_TAIL);
    const onToggle = (ev: Event) => {
      const detail = (ev as CustomEvent<{ sessionId?: string }>).detail;
      if (detail?.sessionId && detail.sessionId !== sessionId) return;
      setSideOpen((v) => !v);
    };
    window.addEventListener("qterm:toggle-side-chat", onToggle);
    return () => window.removeEventListener("qterm:toggle-side-chat", onToggle);
  }, [sessionId]);

  const readOnly = !!manager?.readOnly;
  const locked = !!manager;
  const hiddenCount = Math.max(0, state.items.length - mountTail);
  const visibleItems = hiddenCount > 0 ? state.items.slice(hiddenCount) : state.items;

  const sessionActions = (
    <>
      <WithTooltip label="Fork session">
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-7 text-muted-foreground"
          onClick={() => void forkSession(sessionId)}
        >
          <GitFork className="size-3.5" />
        </Button>
      </WithTooltip>
      <WithTooltip label="Hand off">
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-7 text-muted-foreground"
          onClick={() => openHandoffTray(sessionId)}
        >
          <ArrowRightLeft className="size-3.5" />
        </Button>
      </WithTooltip>
    </>
  );

  const composer = (
    <div className="space-y-1.5">
      {!readOnly ? <ExtensionComposerActions actions={chatParts.composerActions} /> : null}
      <ChatComposer
        working={state.working}
        canRetry={state.canRetry}
        suggestion={state.suggestion}
        activity={state.activity}
        onSend={(text) => ChatSend(sessionId, text)}
        onInterrupt={() => void ChatInterrupt(sessionId)}
        onRetry={() => void ChatRetry(sessionId)}
      />
    </div>
  );

  const proposeFromSide = async (item: ChatItem) => {
    const prompt = (item.text || item.summary || "").trim();
    if (!prompt) return;
    await ChatProposeSideChange(sessionId, item.summary || prompt.slice(0, 120), prompt);
    setSideOpen(true);
  };

  return (
    <div className="flex h-full min-h-0 w-full bg-background">
      <div className="flex min-w-0 flex-1 flex-col">
        {!readOnly ? (
          <ChatToolbar
            permissionMode={state.permissionMode}
            model={state.model}
            modes={modes}
            models={models}
            disabled={readOnly}
            contextUsed={state.contextUsed}
            contextMax={state.contextMax}
            sideOpen={sideOpen}
            onPermissionMode={(mode) => void ChatSetPermissionMode(sessionId, mode)}
            onModel={(model) => void ChatSetModel(sessionId, model)}
            onToggleSide={() => setSideOpen((v) => !v)}
            trailing={sessionActions}
          />
        ) : (
          <div className="flex shrink-0 items-center justify-end gap-1 border-b border-border/40 px-3 py-1.5">
            {sessionActions}
          </div>
        )}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
          {chatParts.timeline ? (
            <ExtensionChatTimeline
              extensionId={chatParts.timeline.extensionId}
              entry={chatParts.timeline.entry}
              title={chatParts.timeline.title}
            />
          ) : (
            <>
              {state.items.length === 0 ? (
                <p className="text-[13px] text-muted-foreground">
                  Chat is connected to this agent session. Send a message to begin.
                </p>
              ) : null}
              {hiddenCount > 0 ? (
                <button
                  type="button"
                  className="w-full rounded-md border border-border/50 px-3 py-1.5 text-[11px] text-muted-foreground hover:bg-accent/40 hover:text-foreground"
                  onClick={() => setMountTail((n) => n + CHAT_MOUNT_TAIL)}
                >
                  Show {Math.min(CHAT_MOUNT_TAIL, hiddenCount)} earlier
                  {hiddenCount > CHAT_MOUNT_TAIL ? ` (${hiddenCount} hidden)` : ""}
                </button>
              ) : null}
              {visibleItems.map((item) => (
                <div key={item.id}>
                  <ChatItemView
                    item={item}
                    disabled={readOnly}
                    onPermission={(itemId, approved) => void ChatRespondPermission(sessionId, itemId, approved)}
                    onRecovery={(itemId, action) => void ChatRespondRecovery(sessionId, itemId, action)}
                    onForm={(itemId, approved) => void ChatRespondForm(sessionId, itemId, approved)}
                    onRunShell={(command) => ChatRunShell(sessionId, command)}
                  />
                  {!readOnly ? (
                    <ExtensionMessageActions
                      actions={chatParts.messageActions}
                      role={item.kind === "user" ? "user" : "assistant"}
                    />
                  ) : null}
                </div>
              ))}
            </>
          )}
          {state.error ? <p className="text-[12.5px] text-destructive">{state.error}</p> : null}
          <div ref={bottomRef} />
        </div>
        {locked && readOnly ? (
          <div className="p-3">
            <ManagedBar manager={manager!} sessionId={sessionId} />
          </div>
        ) : locked && !readOnly ? (
          <div className="space-y-2 p-3 pt-0">
            <ManagedBar
              manager={manager!}
              sessionId={sessionId}
              note="You can still message or stop it."
            />
            {composer}
          </div>
        ) : (
          composer
        )}
      </div>
      <ChatSidePanel
        open={sideOpen}
        state={side}
        disabled={readOnly}
        onClose={() => setSideOpen(false)}
        onSend={(text) => ChatSideSend(sessionId, text)}
        onPropose={proposeFromSide}
      />
    </div>
  );
}
