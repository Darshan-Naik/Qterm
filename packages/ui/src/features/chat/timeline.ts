import { startsSession } from "./delegation/taskMessages.ts";
import { withoutBookkeeping } from "./turnCalls.ts";
import type { ChatItem } from "./types.ts";

/** One row of the rendered timeline: a single item, or a run of steps folded together. */
export type TimelineEntry =
  | { kind: "item"; key: string; item: ChatItem }
  | {
      kind: "steps";
      key: string;
      items: ChatItem[];
      /** Steps of the sub-agents started by calls in this run, by the call's id. */
      sub?: ReadonlyMap<string, ChatItem[]>;
    };

export type Timeline = {
  entries: TimelineEntry[];
  /** A delegating call's id → the steps its sub-agent took, in order. */
  subSteps: ReadonlyMap<string, ChatItem[]>;
};

const DELEGATE_TOOL = /^(task|agent)$|subagent|collab/i;

/** A call that hands work to a sub-agent. */
export function isDelegateTool(item: ChatItem): boolean {
  return item.kind === "tool" && DELEGATE_TOOL.test(item.name || "");
}

/** A tool call that recorded the user's answers reads as part of the conversation. */
export function isAnsweredQuestion(item: ChatItem): boolean {
  return item.kind === "tool" && !!item.answers && Object.keys(item.answers).length > 0;
}

/**
 * Takes a sub-agent's own steps out of the main thread, filed under the call
 * that started it. That call owns the agent by the agent's id and by its own
 * id: steps are tagged with the call's id until the agent's id is known.
 */
export function splitSubAgentSteps(items: ChatItem[]): {
  main: ChatItem[];
  subSteps: Map<string, ChatItem[]>;
} {
  const owners = new Map<string, string>();
  const subSteps = new Map<string, ChatItem[]>();
  let main: ChatItem[] | null = null;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (isDelegateTool(it)) {
      if (it.agentId && !owners.has(it.agentId)) owners.set(it.agentId, it.id);
      if (!owners.has(it.id)) owners.set(it.id, it.id);
    }
    const parent =
      (it.kind === "tool" || it.kind === "thinking") && it.agentId ? owners.get(it.agentId) : undefined;
    if (parent && parent !== it.id) {
      const list = subSteps.get(parent);
      if (list) list.push(it);
      else subSteps.set(parent, [it]);
      if (main === null) main = items.slice(0, i);
      continue;
    }
    if (main !== null) main.push(it);
  }
  return { main: main ?? items, subSteps };
}

/**
 * Groups consecutive tool calls and thoughts into step runs. Plan-like calls,
 * answered questions and sessions the agent started stay as their own rows.
 */
export function groupSteps(
  items: ChatItem[],
  isPlanLike: (item: ChatItem) => boolean
): TimelineEntry[] {
  const out: TimelineEntry[] = [];
  let buf: ChatItem[] = [];

  const flush = () => {
    if (buf.length === 0) return;
    if (buf.length === 1 && buf[0].kind === "thinking") {
      out.push({ kind: "item", key: buf[0].id, item: buf[0] });
    } else {
      out.push({ kind: "steps", key: `steps-${buf[0].id}`, items: buf });
    }
    buf = [];
  };

  for (const it of items) {
    const step =
      (it.kind === "tool" && !isPlanLike(it) && !isAnsweredQuestion(it) && !startsSession(it)) ||
      it.kind === "thinking";
    if (step) {
      buf.push(it);
      continue;
    }
    flush();
    out.push({ kind: "item", key: it.id, item: it });
  }
  flush();
  return out;
}

function sameItems(a: ChatItem[], b: ChatItem[]): boolean {
  return a.length === b.length && a.every((it, i) => it === b[i]);
}

function sameSub(a?: ReadonlyMap<string, ChatItem[]>, b?: ReadonlyMap<string, ChatItem[]>): boolean {
  if (!a || !b) return !a && !b;
  if (a.size !== b.size) return false;
  for (const [id, list] of a) if (b.get(id) !== list) return false;
  return true;
}

function sameEntry(a: TimelineEntry, b: TimelineEntry): boolean {
  if (a.kind === "item") return b.kind === "item" && a.item === b.item;
  return (
    b.kind === "steps" && sameItems(a.items, b.items) && sameSub(a.sub, b.sub)
  );
}

function attachSub(entry: TimelineEntry, subSteps: ReadonlyMap<string, ChatItem[]>): TimelineEntry {
  if (entry.kind !== "steps" || subSteps.size === 0) return entry;
  let sub: Map<string, ChatItem[]> | undefined;
  for (const it of entry.items) {
    const list = subSteps.get(it.id);
    if (!list) continue;
    sub = sub ?? new Map();
    sub.set(it.id, list);
  }
  return sub ? { ...entry, sub } : entry;
}

/**
 * The timeline for `items`, reusing every entry and step list from `prev`
 * that didn't change. While a reply streams only the changed item gets a new
 * identity, so memoised rows above it skip rendering.
 */
export function buildTimeline(
  items: ChatItem[],
  isPlanLike: (item: ChatItem) => boolean,
  prev?: Timeline | null
): Timeline {
  const { main, subSteps } = splitSubAgentSteps(withoutBookkeeping(items));
  if (prev) {
    for (const [id, list] of subSteps) {
      const was = prev.subSteps.get(id);
      if (was && sameItems(was, list)) subSteps.set(id, was);
    }
  }
  const fresh = groupSteps(main, isPlanLike).map((e) => attachSub(e, subSteps));
  if (!prev) return { entries: fresh, subSteps };

  const before = new Map(prev.entries.map((e) => [e.key, e]));
  const entries = fresh.map((e) => {
    const was = before.get(e.key);
    return was && sameEntry(was, e) ? was : e;
  });
  return { entries, subSteps };
}

/**
 * Rough height of a timeline row before the DOM measures it, so a long chat's
 * scrollbar and jumps land close to the real offsets without flat-height jumps.
 */
export function estimateEntrySize(entry: TimelineEntry): number {
  if (entry.kind === "steps") return 36;
  const item = entry.item;
  if (item.kind === "thinking") return 36;
  if (item.kind === "user") {
    const len = item.text?.length ?? 0;
    const lines = Math.max(1, Math.ceil(len / 72));
    return Math.min(44 + lines * 22 + (item.imageCount ? 120 : 0), 320);
  }
  if (item.kind === "assistant") {
    const text = item.text ?? "";
    const cap = Math.min(text.length, 4000);
    let breaks = 0;
    for (let i = 0; i < cap; i++) if (text.charCodeAt(i) === 10) breaks++;
    const lines = Math.max(1, Math.ceil(text.length / 88), breaks + 1);
    return Math.min(36 + lines * 22, 960);
  }
  if (item.kind === "tool") return 120;
  return 64;
}
