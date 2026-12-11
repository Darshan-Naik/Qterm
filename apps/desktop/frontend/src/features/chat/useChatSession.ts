import { useEffect, useState } from "react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { GetChatSideState, GetChatState } from "../../../wailsjs/go/main/App";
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
    contextUsed: raw.contextUsed,
    contextMax: raw.contextMax,
    nextStep: raw.nextStep,
  };
}

function upsertItem(items: ChatItem[], item: ChatItem): ChatItem[] {
  const next = [...items];
  const idx = next.findIndex((i) => i.id === item.id);
  if (idx >= 0) next[idx] = item;
  else next.push(item);
  return next;
}

/** Subscribe to Go chat timeline for one session. State stays off React for PTY; chat items are discrete. */
export function useChatSession(sessionId: string) {
  const [state, setState] = useState<ChatState>(() => empty(sessionId));
  const [side, setSide] = useState<ChatState>(() => empty(sessionId));

  useEffect(() => {
    let cancelled = false;
    setState(empty(sessionId));
    setSide(empty(sessionId));
    void GetChatState(sessionId).then((raw) => {
      if (cancelled || !raw) return;
      setState(mapState(sessionId, raw as ChatState));
    });
    void GetChatSideState(sessionId).then((raw) => {
      if (cancelled || !raw) return;
      setSide(mapState(sessionId, raw as ChatState));
    });
    const offEvent = EventsOn("chat:event", (ev: ChatEvent) => {
      if (!ev || ev.sessionId !== sessionId) return;
      if (ev.type === "side-item" && ev.item) {
        setSide((prev) => ({ ...prev, items: upsertItem(prev.items, ev.item!) }));
        return;
      }
      if (ev.type === "side-working" && typeof ev.working === "boolean") {
        setSide((prev) => ({
          ...prev,
          working: ev.working!,
          activity: ev.working ? prev.activity || "thinking" : undefined,
        }));
        return;
      }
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
          return { ...prev, items: upsertItem(prev.items, ev.item) };
        }
        if (ev.type === "state" && ev.state) {
          return mapState(sessionId, ev.state);
        }
        return prev;
      });
    });
    const offContext = EventsOn(
      "chat:context",
      (payload: { sessionId?: string; used?: number; max?: number }) => {
        if (!payload || payload.sessionId !== sessionId) return;
        setState((prev) => ({
          ...prev,
          contextUsed: payload.used,
          contextMax: payload.max,
        }));
      }
    );
    return () => {
      cancelled = true;
      offEvent?.();
      offContext?.();
    };
  }, [sessionId]);

  return { state, side };
}
