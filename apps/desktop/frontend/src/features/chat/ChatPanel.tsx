import { useEffect, useRef, useState } from "react";
import { ArrowRightLeft, GitFork } from "lucide-react";
import { ChatSend, ChatInterrupt, SessionManager } from "../../../wailsjs/go/main/App";
import { ManagedBar } from "@/features/managed";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { forkSession, openHandoffTray } from "@/lib/sessionArchive";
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
      <div className="flex shrink-0 items-center justify-end gap-1 border-b border-border/30 px-3 py-1.5">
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
      </div>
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
          <ManagedBar manager={manager!} />
        </div>
      ) : locked && !readOnly ? (
        <div className="space-y-2 p-3 pt-0">
          <ManagedBar manager={manager!} note="You can still message or stop it." />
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
