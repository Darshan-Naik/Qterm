import { useCallback, useEffect, useMemo, useState } from "react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { ChatSessionModels, GetChatSideState, GetChatState } from "../../../wailsjs/go/main/App";
import type {
  ChatApproval,
  ChatCommand,
  ChatEvent,
  ChatItem,
  ChatModelsSnap,
  ChatState,
} from "./types";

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
    effort: raw.effort,
    suggestion: raw.suggestion,
    error: raw.error,
    canRetry: !!raw.canRetry,
    activity: raw.activity,
    contextUsed: raw.contextUsed,
    contextMax: raw.contextMax,
    nextStep: raw.nextStep,
    approvals: Array.isArray(raw.approvals) ? (raw.approvals as ChatApproval[]) : [],
    backgroundTasks: Array.isArray(raw.backgroundTasks) ? raw.backgroundTasks : [],
    queued: Array.isArray(raw.queued) ? raw.queued : [],
    canUndoRewind: !!raw.canUndoRewind,
    steers: !!raw.steers,
    midTurnChanges: raw.midTurnChanges ?? undefined,
  };
}

function upsertItem(items: ChatItem[], item: ChatItem): ChatItem[] {
  const next = [...items];
  const idx = next.findIndex((i) => i.id === item.id);
  if (idx >= 0) next[idx] = item;
  else next.push(item);
  return next;
}

/** Subscribe to Go chat timeline, context, slash commands, and ACP approvals for one session. */
export function useChatSession(sessionId: string) {
  const [state, setState] = useState<ChatState>(() => empty(sessionId));
  const [side, setSide] = useState<ChatState>(() => empty(sessionId));
  const [commands, setCommands] = useState<ChatCommand[]>([]);
  // Answered (or failed) approvals hidden until the next state drops them.
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set());
  const [sideDismissed, setSideDismissed] = useState<ReadonlySet<string>>(() => new Set());
  const [modelsSnap, setModelsSnap] = useState<ChatModelsSnap | null>(null);
  // False until the first snapshot lands, so the panel never flashes the empty prompt.
  const [loaded, setLoaded] = useState(false);

  const dismissApproval = useCallback((approvalId: string) => {
    setDismissed((prev) => {
      if (prev.has(approvalId)) return prev;
      const next = new Set(prev);
      next.add(approvalId);
      return next;
    });
  }, []);

  const dismissSideApproval = useCallback((approvalId: string) => {
    setSideDismissed((prev) => {
      if (prev.has(approvalId)) return prev;
      const next = new Set(prev);
      next.add(approvalId);
      return next;
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    setState(empty(sessionId));
    setSide(empty(sessionId));
    setCommands([]);
    setDismissed(new Set());
    setSideDismissed(new Set());
    setModelsSnap(null);
    setLoaded(false);

    void GetChatState(sessionId)
      .then((raw) => {
        if (cancelled) return;
        if (raw) setState(mapState(sessionId, raw as ChatState));
        setLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setLoaded(true);
      });

    void GetChatSideState(sessionId)
      .then((raw) => {
        if (cancelled || !raw) return;
        setSide(mapState(sessionId, raw as ChatState));
      })
      .catch(() => undefined);

    void ChatSessionModels(sessionId)
      .then((raw) => {
        if (cancelled || !raw) return;
        setModelsSnap(raw as ChatModelsSnap);
      })
      .catch(() => undefined);

    const offEvent = EventsOn("chat:event", (ev: ChatEvent) => {
      if (!ev || ev.sessionId !== sessionId) return;
      if (ev.type === "side-cleared") {
        setSide(empty(sessionId));
        setSideDismissed(new Set());
        return;
      }
      if (ev.type === "side-state" && ev.state) {
        setSide(mapState(sessionId, ev.state));
        return;
      }
      if (ev.type === "side-item" && ev.item) {
        setSide((prev) => ({ ...prev, error: undefined, items: upsertItem(prev.items, ev.item!) }));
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
      if (ev.type === "side-error" && ev.error) {
        setSide((prev) => ({ ...prev, error: ev.error, working: false, activity: undefined }));
        return;
      }
      if (ev.type === "state" && ev.state) setLoaded(true);
      setState((prev) => {
        if (ev.type === "cleared") return empty(sessionId);
        if (ev.type === "working" && typeof ev.working === "boolean") {
          return {
            ...prev,
            working: ev.working,
            canRetry: ev.working ? false : prev.canRetry,
            activity: ev.working ? prev.activity : undefined,
            error: ev.working ? undefined : prev.error,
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

    const offCommands = EventsOn(
      "chat:commands",
      (payload: { sessionId?: string; commands?: ChatCommand[] }) => {
        if (!payload || payload.sessionId !== sessionId) return;
        if (Array.isArray(payload.commands)) {
          setCommands(payload.commands);
        }
      }
    );

    const offApproval = EventsOn(
      "chat:approval",
      (payload: { sessionId?: string; approval?: ChatApproval }) => {
        if (!payload || payload.sessionId !== sessionId || !payload.approval) return;
        const incoming: ChatApproval = {
          ...payload.approval,
          id: payload.approval.id || "approval",
        };
        // The state snapshot is the record; this only shows a new card before it lands.
        setState((prev) => ({
          ...prev,
          approvals: [...(prev.approvals || []).filter((a) => a.id !== incoming.id), incoming],
        }));
      }
    );

    const offModels = EventsOn(
      "chat:models",
      (payload: ChatModelsSnap) => {
        if (!payload || payload.sessionId !== sessionId) return;
        setModelsSnap(payload);
      }
    );

    const offProviders = EventsOn("providers:changed", () => {
      void ChatSessionModels(sessionId)
        .then((raw) => {
          if (cancelled || !raw) return;
          setModelsSnap(raw as ChatModelsSnap);
        })
        .catch(() => undefined);
    });

    return () => {
      cancelled = true;
      offEvent?.();
      offContext?.();
      offCommands?.();
      offApproval?.();
      offModels?.();
      offProviders?.();
    };
  }, [sessionId]);

  // Forget dismissals once Go drops the approval, so a reused id shows again.
  useEffect(() => {
    setDismissed((prev) => {
      if (prev.size === 0) return prev;
      const live = new Set((state.approvals || []).map((a) => a.id));
      const next = new Set([...prev].filter((id) => live.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [state.approvals]);

  useEffect(() => {
    setSideDismissed((prev) => {
      if (prev.size === 0) return prev;
      const live = new Set((side.approvals || []).map((a) => a.id));
      const next = new Set([...prev].filter((id) => live.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [side.approvals]);

  const approvals = useMemo(() => {
    const list = state.approvals || [];
    return dismissed.size ? list.filter((a) => !dismissed.has(a.id)) : list;
  }, [state.approvals, dismissed]);

  const sideApprovals = useMemo(() => {
    const list = side.approvals || [];
    return sideDismissed.size ? list.filter((a) => !sideDismissed.has(a.id)) : list;
  }, [side.approvals, sideDismissed]);

  return {
    state,
    side,
    commands,
    approvals,
    sideApprovals,
    modelsSnap,
    dismissApproval,
    dismissSideApproval,
    loaded,
  };
}
