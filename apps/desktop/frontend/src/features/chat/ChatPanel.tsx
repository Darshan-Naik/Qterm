import { useEffect, useRef, useState } from "react";
import { ChatSend, ChatInterrupt, SessionManager } from "../../../wailsjs/go/main/App";
import { ManagedBar } from "@/features/managed";
import { ChatComposer } from "./ChatComposer";
import { ChatItemView } from "./ChatItemView";
import { useChatSession } from "./useChatSession";
import type { SessionManagerInfo } from "./types";

export function ChatPanel({ sessionId }: { sessionId: string }) {
  const state = useChatSession(sessionId);
  const [manager, setManager] = useState<SessionManagerInfo | null>(null);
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
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [state.items.length, state.working]);

  const readOnly = !!manager?.readOnly;
  const locked = !!manager;

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-background">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {state.items.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">
            Chat is connected to this agent session. Send a message to begin.
          </p>
        ) : null}
        {state.items.map((item) => (
          <ChatItemView key={item.id} item={item} />
        ))}
        {state.working ? (
          <p className="text-[12px] text-muted-foreground">Agent is working…</p>
        ) : null}
        {state.error ? (
          <p className="text-[12.5px] text-destructive">{state.error}</p>
        ) : null}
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
          <ChatComposer
            working={state.working}
            suggestion={state.suggestion}
            onSend={(text) => ChatSend(sessionId, text)}
            onInterrupt={() => void ChatInterrupt(sessionId)}
          />
        </div>
      ) : (
        <ChatComposer
          working={state.working}
          suggestion={state.suggestion}
          onSend={(text) => ChatSend(sessionId, text)}
          onInterrupt={() => void ChatInterrupt(sessionId)}
        />
      )}
    </div>
  );
}
