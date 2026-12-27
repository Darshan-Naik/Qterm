import { applyChatEvent, applyLoadedState, emptyChatState, mapChatState, upsertChatItem } from "./chatEvents.ts";
import type { ChatApproval, ChatCommand, ChatEvent, ChatModelsSnap, ChatState } from "./types.ts";

/** A chat as this window last knew it. */
export type ChatSessionView = {
  state: ChatState;
  side: ChatState;
  commands: ChatCommand[];
  models: ChatModelsSnap | null;
  /** False until the first snapshot lands, so the panel never flashes the empty prompt. */
  loaded: boolean;
};

type Sources = {
  state: (sessionId: string) => Promise<ChatState | null | undefined>;
  side: (sessionId: string) => Promise<ChatState | null | undefined>;
  models: (sessionId: string) => Promise<ChatModelsSnap | null | undefined>;
};

type Entry = {
  view: ChatSessionView;
  listeners: Set<() => void>;
  /** The whole conversation was read, and every change since came as an event. */
  whole: boolean;
  loading: boolean;
  /** How often it was cleared: a read from before that is out of date. */
  cleared: number;
};

// Chats kept after their tab is left. One that isn't is read again when shown.
const KEPT_HIDDEN = 12;

/**
 * The chats this window has shown. One stays up to date after its tab is left,
 * from the same events a panel on screen draws from, so coming back to it is
 * instant and nothing is read again.
 */
export function createChatSessions(sources: Sources, keepHidden = KEPT_HIDDEN) {
  // Least recently shown first.
  const entries = new Map<string, Entry>();

  const entryOf = (id: string): Entry => {
    let entry = entries.get(id);
    if (!entry) {
      const empty = emptyChatState(id);
      entry = {
        view: { state: empty, side: empty, commands: [], models: null, loaded: false },
        listeners: new Set(),
        whole: false,
        loading: false,
        cleared: 0,
      };
      entries.set(id, entry);
    }
    return entry;
  };

  const update = (id: string, change: (view: ChatSessionView) => Partial<ChatSessionView>) => {
    const entry = entries.get(id);
    if (!entry) return;
    entry.view = { ...entry.view, ...change(entry.view) };
    for (const listener of [...entry.listeners]) listener();
  };

  const trim = () => {
    const hidden = [...entries].filter(([, entry]) => entry.listeners.size === 0);
    for (const [id] of hidden.slice(0, Math.max(0, hidden.length - keepHidden))) entries.delete(id);
  };

  const loadModels = (id: string) => {
    void sources
      .models(id)
      .then((models) => {
        if (models) update(id, () => ({ models }));
      })
      .catch(() => undefined);
  };

  const load = (id: string, entry: Entry) => {
    if (entry.whole || entry.loading) return;
    entry.loading = true;
    const { cleared } = entry;
    void sources
      .state(id)
      .then((raw) => {
        if (entry.cleared !== cleared) raw = null;
        else entry.whole = true;
        update(id, ({ state }) => ({ loaded: true, state: raw ? applyLoadedState(state, id, raw) : state }));
      })
      .catch(() => update(id, () => ({ loaded: true })))
      .finally(() => {
        entry.loading = false;
      });
    void sources
      .side(id)
      .then((raw) => {
        if (raw) update(id, () => ({ side: mapChatState(id, raw) }));
      })
      .catch(() => undefined);
  };

  return {
    view: (id: string): ChatSessionView => entryOf(id).view,

    subscribe(id: string, listener: () => void): () => void {
      const entry = entryOf(id);
      entry.listeners.add(listener);
      return () => {
        entry.listeners.delete(listener);
        trim();
      };
    },

    /** A panel shows this chat: read what isn't known of it yet. */
    open(id: string) {
      if (!id) return;
      const entry = entryOf(id);
      entries.delete(id);
      entries.set(id, entry);
      load(id, entry);
      loadModels(id);
    },

    /** What this chat says is shown somewhere else: read it, without starting its agent. */
    follow(id: string) {
      if (id) load(id, entryOf(id));
    },

    /** Agents were added, removed or updated. A hidden chat asks when it is shown. */
    refreshModels() {
      for (const [id, entry] of entries) if (id && entry.listeners.size > 0) loadModels(id);
    },

    setModels(models: ChatModelsSnap) {
      update(models.sessionId, () => ({ models }));
    },

    setCommands(id: string, commands: ChatCommand[]) {
      update(id, () => ({ commands }));
    },

    setContext(id: string, contextUsed?: number, contextMax?: number) {
      update(id, ({ state }) => ({ state: { ...state, contextUsed, contextMax } }));
    },

    /** The state snapshot is the record; this only shows a new card before it lands. */
    addApproval(id: string, approval: ChatApproval) {
      const incoming = { ...approval, id: approval.id || "approval" };
      update(id, ({ state }) => ({
        state: { ...state, approvals: [...(state.approvals || []).filter((a) => a.id !== incoming.id), incoming] },
      }));
    },

    apply(ev: ChatEvent) {
      const id = ev.sessionId;
      const entry = entries.get(id);
      if (!entry) return;
      if (ev.type === "cleared") {
        // Its conversation has to be read again if it is ever shown again.
        entry.whole = false;
        entry.cleared += 1;
        if (entry.listeners.size === 0) {
          entries.delete(id);
          return;
        }
      }
      update(id, (view) => {
        const side = applySideEvent(view.side, id, ev);
        if (side) return { side };
        return {
          state: applyChatEvent(view.state, id, ev),
          loaded: view.loaded || (ev.type === "state" && !!ev.state),
        };
      });
    },
  };
}

/** The side chat after an event about it, or null when it is about the chat itself. */
function applySideEvent(side: ChatState, id: string, ev: ChatEvent): ChatState | null {
  switch (ev.type) {
    case "side-cleared":
      return emptyChatState(id);
    case "side-state":
      return ev.state ? mapChatState(id, ev.state) : side;
    case "side-item":
      return ev.item ? { ...side, error: undefined, items: upsertChatItem(side.items, ev.item) } : side;
    case "side-working":
      return {
        ...side,
        working: !!ev.working,
        activity: ev.working ? side.activity || "thinking" : undefined,
      };
    case "side-error":
      return ev.error ? { ...side, error: ev.error, working: false, activity: undefined } : side;
    default:
      return null;
  }
}
