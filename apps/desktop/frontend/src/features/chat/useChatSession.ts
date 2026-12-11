import { useEffect, useState } from "react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { GetChatState } from "../../../wailsjs/go/main/App";
import type { ChatEvent, ChatItem, ChatState } from "./types";

const empty = (sessionId: string): ChatState => ({
  sessionId,
  items: [],
  working: false,
});

function mapState(sessionId: string, raw: Partial<ChatState> | null | undefined): ChatState {
  if (!raw) return empty(sessionId);
  return {
    sessionId,
    items: (raw.items as ChatItem[]) || [],
    working: !!raw.working,
    permissionMode: raw.permissionMode,
    model: raw.model,
    suggestion: raw.suggestion,
    error: raw.error,
    canRetry: !!raw.canRetry,
    activity: raw.activity,
  };
}

/** Subscribe to Go chat timeline for one session. State stays off React for PTY; chat items are discrete. */
export function useChatSession(sessionId: string) {
  const [state, setState] = useState<ChatState>(() => empty(sessionId));

  useEffect(() => {
    let cancelled = false;
    setState(empty(sessionId));
    void GetChatState(sessionId).then((raw) => {
      if (cancelled || !raw) return;
      setState(mapState(sessionId, raw as ChatState));
    });
    const off = EventsOn("chat:event", (ev: ChatEvent) => {
      if (!ev || ev.sessionId !== sessionId) return;
      setState((prev) => {
        if (ev.type === "cleared") return empty(sessionId);
        if (ev.type === "working" && typeof ev.working === "boolean") {
          return {
            ...prev,
            working: ev.working,
            canRetry: ev.working ? false : prev.canRetry,
            activity: ev.working ? prev.activity : undefined,
          };
        }
        if (ev.type === "error" && ev.error) {
          return { ...prev, error: ev.error, working: false, canRetry: true };
        }
        if (ev.type === "item" && ev.item) {
          const items = [...prev.items];
          const idx = items.findIndex((i) => i.id === ev.item!.id);
          if (idx >= 0) items[idx] = ev.item;
          else items.push(ev.item);
          return { ...prev, items };
        }
        if (ev.type === "state" && ev.state) {
          return mapState(sessionId, ev.state);
        }
        return prev;
      });
    });
    return () => {
      cancelled = true;
      off?.();
    };
  }, [sessionId]);

  return state;
}
