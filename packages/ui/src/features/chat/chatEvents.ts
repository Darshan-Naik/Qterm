import type { ChatApproval, ChatEvent, ChatItem, ChatState } from "./types";

/** What Go says about a chat, folded into the state the panel draws. */

export const emptyChatState = (sessionId: string): ChatState => ({
  sessionId,
  items: [],
  working: false,
});

/** Nothing said or under way yet: at most the notices a chat opens on. */
export function isChatUnstarted(state: ChatState): boolean {
  return !state.error && !state.working && state.items.every((it) => it.kind === "notice");
}

/** Go's snapshot with the fields it leaves out when empty filled in. */
export function mapChatState(
  sessionId: string,
  raw: Partial<ChatState> | null | undefined
): ChatState {
  if (!raw) return emptyChatState(sessionId);
  return {
    sessionId,
    seq: raw.seq,
    items: (raw.items as ChatItem[]) || [],
    working: !!raw.working,
    permissionMode: raw.permissionMode,
    model: raw.model,
    effort: raw.effort,
    boosts: raw.boosts,
    nextAgent: raw.nextAgent || undefined,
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
    midTurn: raw.midTurn ?? undefined,
    turnStartedAt: raw.turnStartedAt || undefined,
    newest: raw.newest ?? undefined,
  };
}

export function upsertChatItem(items: ChatItem[], item: ChatItem): ChatItem[] {
  const next = [...items];
  // Nearly always the last one: a reply being written.
  let at = next.length - 1;
  while (at >= 0 && next[at].id !== item.id) at -= 1;
  if (at >= 0) next[at] = item;
  else next.push(item);
  return next;
}

/** Whether something numbered `seq` is older than what is already shown. */
const isStale = (prev: ChatState, seq: number | undefined): boolean =>
  seq !== undefined && prev.seq !== undefined && seq < prev.seq;

/**
 * The snapshot a panel asks for when it opens. Events that landed while it
 * was on its way are newer than it, so they stay on top.
 */
export function applyLoadedState(prev: ChatState, sessionId: string, raw: ChatState): ChatState {
  const loaded = mapChatState(sessionId, raw);
  if (!isStale(prev, loaded.seq)) {
    return prev.seq === undefined && prev.items.length > 0
      ? { ...loaded, items: prev.items.reduce(upsertChatItem, loaded.items) }
      : loaded;
  }
  return { ...prev, items: prev.items.reduce(upsertChatItem, loaded.items) };
}

export function applyChatEvent(prev: ChatState, sessionId: string, ev: ChatEvent): ChatState {
  switch (ev.type) {
    case "cleared":
      return emptyChatState(sessionId);
    case "working":
      if (typeof ev.working !== "boolean" || isStale(prev, ev.seq)) return prev;
      return {
        ...prev,
        seq: ev.seq ?? prev.seq,
        working: ev.working,
        turnStartedAt: ev.working ? ev.turnStartedAt || prev.turnStartedAt : undefined,
        canRetry: ev.working ? false : prev.canRetry,
        activity: ev.working ? prev.activity : undefined,
        error: ev.working ? undefined : prev.error,
      };
    case "error":
      return ev.error ? { ...prev, error: ev.error, working: false, canRetry: true } : prev;
    case "item":
      return ev.item ? { ...prev, items: upsertChatItem(prev.items, ev.item) } : prev;
    case "state":
      return ev.state && !isStale(prev, ev.seq) ? mapChatState(sessionId, ev.state) : prev;
    case "meta":
      return ev.state && !isStale(prev, ev.seq)
        ? { ...mapChatState(sessionId, ev.state), items: prev.items }
        : prev;
    default:
      return prev;
  }
}
