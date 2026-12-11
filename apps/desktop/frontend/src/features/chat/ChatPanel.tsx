import { useEffect, useRef, useState } from "react";
import {
  ChatInterrupt,
  ChatModels,
  ChatPermissionModes,
  ChatRespondPermission,
  ChatRetry,
  ChatSend,
  ChatSetModel,
  ChatSetPermissionMode,
  SessionManager,
} from "../../../wailsjs/go/main/App";
import { ManagedBar } from "@/features/managed";
import { ChatComposer } from "./ChatComposer";
import { ChatItemView } from "./ChatItemView";
import { ChatToolbar } from "./ChatToolbar";
import { useChatSession } from "./useChatSession";
import type { ChatModeOption, ChatModelOption, SessionManagerInfo } from "./types";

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

export function ChatPanel({ sessionId }: { sessionId: string }) {
  const state = useChatSession(sessionId);
  const [manager, setManager] = useState<SessionManagerInfo | null>(null);
  const [modes, setModes] = useState<ChatModeOption[]>(FALLBACK_MODES);
  const [models, setModels] = useState<ChatModelOption[]>(FALLBACK_MODELS);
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

  const readOnly = !!manager?.readOnly;
  const locked = !!manager;

  const composer = (
    <ChatComposer
      working={state.working}
      canRetry={state.canRetry}
      suggestion={state.suggestion}
      activity={state.activity}
      onSend={(text) => ChatSend(sessionId, text)}
      onInterrupt={() => void ChatInterrupt(sessionId)}
      onRetry={() => void ChatRetry(sessionId)}
    />
  );

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-background">
      {!readOnly ? (
        <ChatToolbar
          permissionMode={state.permissionMode}
          model={state.model}
          modes={modes}
          models={models}
          disabled={readOnly}
          onPermissionMode={(mode) => void ChatSetPermissionMode(sessionId, mode)}
          onModel={(model) => void ChatSetModel(sessionId, model)}
        />
      ) : null}
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {state.items.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">
            Chat is connected to this agent session. Send a message to begin.
          </p>
        ) : null}
        {state.items.map((item) => (
          <ChatItemView
            key={item.id}
            item={item}
            disabled={readOnly}
            onPermission={(itemId, approved) => void ChatRespondPermission(sessionId, itemId, approved)}
          />
        ))}
        {state.error ? <p className="text-[12.5px] text-destructive">{state.error}</p> : null}
        <div ref={bottomRef} />
      </div>
      {locked && readOnly ? (
        <div className="p-3">
          <ManagedBar manager={manager!} />
        </div>
      ) : locked && !readOnly ? (
        <div className="space-y-2 p-3 pt-0">
          <ManagedBar manager={manager!} note="You can still message or stop it." />
          {composer}
        </div>
      ) : (
        composer
      )}
    </div>
  );
}
