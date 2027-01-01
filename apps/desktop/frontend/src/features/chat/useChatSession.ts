import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { ChatSessionModels, GetChatSideState, GetChatState } from "../../../wailsjs/go/main/App";
import { sessionsOnMachine } from "@/lib/machines";
import { createChatSessions, type OptimisticChoice } from "./chatSessions";
import type { ChatApproval, ChatCommand, ChatEvent, ChatModelOption, ChatModelsSnap, ChatState } from "./types";

const chats = createChatSessions({
  state: (id) => GetChatState(id) as Promise<ChatState>,
  side: (id) => GetChatSideState(id) as Promise<ChatState>,
  models: (id) => ChatSessionModels(id) as Promise<ChatModelsSnap>,
});

// Once for the window, not per panel: chats whose tab was left are kept up too.
let listening = false;
function listen() {
  if (listening) return;
  listening = true;
  EventsOn("chat:event", (ev: ChatEvent) => {
    if (ev?.sessionId) chats.apply(ev);
  });
  EventsOn("chat:context", (p: { sessionId?: string; used?: number; max?: number }) => {
    if (p?.sessionId) chats.setContext(p.sessionId, p.used, p.max);
  });
  EventsOn("chat:commands", (p: { sessionId?: string; commands?: ChatCommand[] }) => {
    if (p?.sessionId && Array.isArray(p.commands)) chats.setCommands(p.sessionId, p.commands);
  });
  EventsOn("chat:approval", (p: { sessionId?: string; approval?: ChatApproval }) => {
    if (p?.sessionId && p.approval) chats.addApproval(p.sessionId, p.approval);
  });
  EventsOn("chat:models", (snap: ChatModelsSnap) => {
    if (snap?.sessionId) chats.setModels(snap);
  });
  EventsOn("providers:changed", () => chats.refreshModels());
  EventsOn("machine:back", (machineId: string) => chats.reread(sessionsOnMachine(machineId)));
}

/** One session's chat as Go has it: timeline, side chat, slash commands, models and approvals. */
export function useChatSession(sessionId: string) {
  const subscribe = useCallback(
    (onChange: () => void) => {
      listen();
      return chats.subscribe(sessionId, onChange);
    },
    [sessionId]
  );
  const { state, side, commands, models: modelsSnap, loaded } = useSyncExternalStore(subscribe, () =>
    chats.view(sessionId)
  );
  // Answered (or failed) approvals hidden until the next state drops them.
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set());
  const [sideDismissed, setSideDismissed] = useState<ReadonlySet<string>>(() => new Set());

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
    setDismissed(new Set());
    setSideDismissed(new Set());
    chats.open(sessionId);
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

  const optimisticChoice = useCallback(
    (patch: OptimisticChoice, modelsPatch?: { adapterId: string; models: ChatModelOption[] }) =>
      chats.optimisticChoice(sessionId, patch, modelsPatch),
    [sessionId]
  );

  return {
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
  };
}

const IGNORE = () => () => undefined;

/**
 * Another session's chat, for showing what it is up to outside its own panel.
 * Undefined while there is nothing to follow.
 */
export function useFollowedChat(sessionId: string, enabled: boolean): ChatState | undefined {
  const subscribe = useCallback(
    (onChange: () => void) => {
      listen();
      const off = chats.subscribe(sessionId, onChange);
      chats.follow(sessionId);
      return off;
    },
    [sessionId]
  );
  return useSyncExternalStore(enabled ? subscribe : IGNORE, () =>
    enabled ? chats.view(sessionId).state : undefined
  );
}

export type ChatRunsOn = { agent: string; model: string; effort: string };

/**
 * What a chat answers with: the agent picked for its next message ("" for its
 * own), the model by its name and the effort. Changes only when they do, so
 * showing it costs nothing while the agent writes.
 */
export function useChatRunsOn(sessionId: string, enabled: boolean): ChatRunsOn {
  const subscribe = useCallback(
    (onChange: () => void) => {
      listen();
      const off = chats.subscribe(sessionId, onChange);
      chats.follow(sessionId);
      return off;
    },
    [sessionId]
  );
  const key = useSyncExternalStore(enabled ? subscribe : IGNORE, () => {
    if (!enabled) return "";
    const { state, models } = chats.view(sessionId);
    const id = state.model || models?.currentModel || "";
    // With none picked it is the agent's first, as the message box shows it.
    const model = (id ? models?.models?.find((m) => m.id === id) : models?.models?.[0])?.label ?? id;
    return [state.nextAgent ?? "", model, state.effort || models?.currentEffort || ""].join("\n");
  });
  return useMemo(() => {
    const [agent = "", model = "", effort = ""] = key.split("\n");
    return { agent, model, effort };
  }, [key]);
}
