import { applyChatEvent, applyLoadedState, emptyChatState, mapChatState, upsertChatItem } from "./chatEvents.ts";
import type { ChatApproval, ChatCommand, ChatEvent, ChatModelOption, ChatModelsSnap, ChatState } from "./types.ts";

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

/** Fields the composer can show immediately while Go applies the pick. */
export type OptimisticChoice = Partial<
  Pick<ChatState, "permissionMode" | "model" | "effort" | "boosts" | "nextAgent">
>;

type PendingField = { token: number; value: unknown };
type PendingModels = { token: number; adapterId: string; models: ChatModelOption[] };

type Entry = {
  /** Authoritative state as last heard from Go. */
  baseState: ChatState;
  /** Authoritative models snapshot as last heard from Go. */
  baseModels: ChatModelsSnap | null;
  pending: Partial<Record<keyof OptimisticChoice, PendingField>>;
  pendingModels: PendingModels | null;
  nextToken: number;
  view: ChatSessionView;
  listeners: Set<() => void>;
  /** The whole conversation was read, and every change since came as an event. */
  whole: boolean;
  loading: boolean;
  /** How often it was cleared: a read from before that is out of date. */
  cleared: number;
  /** Set while the whole chat is read anew: what has happened since it was asked for. */
  since: ChatState | null;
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

  const withPendingState = (
    base: ChatState,
    pending: Partial<Record<keyof OptimisticChoice, PendingField>>
  ): ChatState => {
    const keys = Object.keys(pending) as (keyof OptimisticChoice)[];
    if (keys.length === 0) return base;
    const next: ChatState = { ...base };
    for (const key of keys) {
      (next as Record<string, unknown>)[key] = pending[key]?.value;
    }
    return next;
  };

  const withPendingModels = (
    base: ChatModelsSnap | null,
    pending: PendingModels | null
  ): ChatModelsSnap | null => {
    if (!pending || !base) return base;
    return { ...base, adapterId: pending.adapterId, models: pending.models };
  };

  const entryOf = (id: string): Entry => {
    let entry = entries.get(id);
    if (!entry) {
      const empty = emptyChatState(id);
      entry = {
        baseState: empty,
        baseModels: null,
        pending: {},
        pendingModels: null,
        nextToken: 0,
        view: { state: empty, side: empty, commands: [], models: null, loaded: false },
        listeners: new Set(),
        whole: false,
        loading: false,
        cleared: 0,
        since: null,
      };
      entries.set(id, entry);
    }
    return entry;
  };

  const notify = (entry: Entry) => {
    for (const listener of [...entry.listeners]) listener();
  };

  const update = (id: string, change: (view: ChatSessionView, entry: Entry) => Partial<ChatSessionView>) => {
    const entry = entries.get(id);
    if (!entry) return;
    const patch = change(entry.view, entry);
    if (patch.state !== undefined) {
      entry.baseState = patch.state;
      patch.state = withPendingState(entry.baseState, entry.pending);
    }
    if (patch.models !== undefined) {
      entry.baseModels = patch.models;
      patch.models = withPendingModels(entry.baseModels, entry.pendingModels);
    }
    entry.view = { ...entry.view, ...patch };
    notify(entry);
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
        const { since } = entry;
        entry.since = null;
        update(id, (_, cur) => ({
          loaded: true,
          state: raw ? applyLoadedState(since ?? cur.baseState, id, raw) : cur.baseState,
        }));
      })
      .catch(() => {
        entry.since = null;
        update(id, () => ({ loaded: true }));
      })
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

    /**
     * Events of these chats were missed: they are read again whole. What is on
     * screen stays until that lands, and is then replaced, not added to.
     */
    reread(ids: Iterable<string>) {
      for (const id of ids) {
        const entry = entries.get(id);
        if (!entry) continue;
        if (entry.listeners.size === 0) {
          entries.delete(id);
          continue;
        }
        entry.whole = false;
        entry.since = emptyChatState(id);
        load(id, entry);
        loadModels(id);
      }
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
      update(id, (_, cur) => ({ state: { ...cur.baseState, contextUsed, contextMax } }));
    },

    /**
     * Shows a composer choice immediately while Go applies it. Rapid picks on
     * the same field each get a newer token so an earlier settling call never
     * clears a later pick; passing the returned meta state on settle avoids any
     * frame gap before the matching `chat:event` arrives.
     */
    optimisticChoice(
      id: string,
      patch: OptimisticChoice,
      modelsPatch?: { adapterId: string; models: ChatModelOption[] }
    ): (settled?: Partial<ChatState> | null, settledModels?: ChatModelsSnap | null) => void {
      const entry = entryOf(id);
      const token = ++entry.nextToken;
      const keys = Object.keys(patch) as (keyof OptimisticChoice)[];
      for (const key of keys) {
        entry.pending[key] = { token, value: patch[key] };
      }
      if (modelsPatch) {
        entry.pendingModels = { token, adapterId: modelsPatch.adapterId, models: modelsPatch.models };
      }
      entry.view = {
        ...entry.view,
        state: withPendingState(entry.baseState, entry.pending),
        models: withPendingModels(entry.baseModels, entry.pendingModels),
      };
      notify(entry);

      let done = false;
      return (settled, settledModels) => {
        if (done) return;
        done = true;
        const cur = entries.get(id);
        if (!cur) return;
        if (settled) {
          const seq = settled.seq;
          const fresh =
            seq !== undefined
              ? cur.baseState.seq === undefined || seq >= cur.baseState.seq
              : cur.baseState.seq === undefined;
          if (fresh) {
            cur.baseState = { ...mapChatState(id, settled), items: cur.baseState.items };
          }
        }
        if (settledModels) {
          cur.baseModels = settledModels;
        }
        for (const key of keys) {
          if (cur.pending[key]?.token === token) delete cur.pending[key];
        }
        if (modelsPatch && cur.pendingModels?.token === token) {
          cur.pendingModels = null;
        }
        cur.view = {
          ...cur.view,
          state: withPendingState(cur.baseState, cur.pending),
          models: withPendingModels(cur.baseModels, cur.pendingModels),
        };
        notify(cur);
      };
    },

    /** The state snapshot is the record; this only shows a new card before it lands. */
    addApproval(id: string, approval: ChatApproval) {
      const incoming = { ...approval, id: approval.id || "approval" };
      update(id, (_, cur) => ({
        state: {
          ...cur.baseState,
          approvals: [...(cur.baseState.approvals || []).filter((a) => a.id !== incoming.id), incoming],
        },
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
        entry.pending = {};
        entry.pendingModels = null;
        if (entry.listeners.size === 0) {
          entries.delete(id);
          return;
        }
      }
      update(id, (view, cur) => {
        const side = applySideEvent(view.side, id, ev);
        if (side) return { side };
        if (cur.since) {
          cur.since = applyChatEvent(cur.since, id, ev);
          return {};
        }
        return {
          state: applyChatEvent(cur.baseState, id, ev),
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
