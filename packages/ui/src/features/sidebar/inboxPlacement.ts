import type { AnimateState } from "../../store/types.ts";
import { statusOfAnim } from "./sidebarStatus.ts";

/**
 * Where each entry of the status / recent sidebar lists sits, kept calm.
 *
 * An agent can flip working → idle → working between tool calls, and filing
 * a row anew on every flip makes the list jump under the pointer. So:
 *  - a move to another section waits until the new state has held for
 *    `settleMs` (urgent moves, like something now needing the user, go at once);
 *  - order inside a section follows activity but refreshes at most every `resortMs`;
 *  - while `held` (pointer on the list, a menu open) nothing moves; entries that
 *    arrive or leave still do, those are real events.
 *
 * Pure: InboxView owns the state and the timers.
 */

export type PlacementTarget = {
  key: string;
  /** Section the entry's live state files it under. */
  section: string;
  /** Latest activity, for order within the section. */
  at: number;
};

export type Placed = {
  section: string;
  sortAt: number;
  /** When `sortAt` last refreshed. */
  sortedAt: number;
  /** A move waiting to settle. */
  pending?: { section: string; since: number };
};

export type PlacementRules = {
  settleMs: number;
  resortMs: number;
  isUrgent: (from: string, to: string) => boolean;
};

export type Placement = {
  placed: Map<string, Placed>;
  /** When something waiting falls due, so the caller can look again. */
  wakeAt: number | null;
};

export function place(
  previous: ReadonlyMap<string, Placed>,
  targets: readonly PlacementTarget[],
  now: number,
  held: boolean,
  rules: PlacementRules
): Placement {
  const placed = new Map<string, Placed>();
  let wakeAt: number | null = null;
  const wakeBy = (at: number) => {
    if (!held && (wakeAt === null || at < wakeAt)) wakeAt = at;
  };

  for (const target of targets) {
    const was = previous.get(target.key);
    if (!was) {
      placed.set(target.key, { section: target.section, sortAt: target.at, sortedAt: now });
      continue;
    }

    if (was.section === target.section) {
      // Back where it is: a waiting move is off.
      let next: Placed = was.pending
        ? { section: was.section, sortAt: was.sortAt, sortedAt: was.sortedAt }
        : was;
      if (target.at !== next.sortAt) {
        const due = next.sortedAt + rules.resortMs;
        if (!held && now >= due) next = { ...next, sortAt: target.at, sortedAt: now };
        else wakeBy(due);
      }
      placed.set(target.key, next);
      continue;
    }

    const since = was.pending?.section === target.section ? was.pending.since : now;
    const due = rules.isUrgent(was.section, target.section) ? now : since + rules.settleMs;
    if (!held && now >= due) {
      placed.set(target.key, { section: target.section, sortAt: target.at, sortedAt: now });
    } else {
      placed.set(target.key, { ...was, pending: { section: target.section, since } });
      wakeBy(due);
    }
  }
  return { placed, wakeAt };
}

export type ArrangedSection = { id: string; keys: string[] };

/** Each section's keys, latest first, in the given section order. */
export function arrange(
  placed: ReadonlyMap<string, Placed>,
  sectionIds: readonly string[]
): ArrangedSection[] {
  const bySection = new Map<string, Array<[string, Placed]>>(sectionIds.map((id) => [id, []]));
  for (const entry of placed) bySection.get(entry[1].section)?.push(entry);
  return sectionIds.map((id) => ({
    id,
    keys: (bySection.get(id) ?? [])
      .sort(([ka, a], [kb, b]) => b.sortAt - a.sortAt || (ka < kb ? -1 : ka > kb ? 1 : 0))
      .map(([key]) => key),
  }));
}

export function arrangementSignature(sections: readonly ArrangedSection[]): string {
  return sections.map((s) => `${s.id}:${s.keys.join(",")}`).join("|");
}

/** Section and index of `key` in a signature, to tell whether it moved. */
export function positionIn(signature: string, key: string): string {
  for (const part of signature.split("|")) {
    const colon = part.indexOf(":");
    const index = part.slice(colon + 1).split(",").indexOf(key);
    if (index !== -1) return `${part.slice(0, colon)}:${index}`;
  }
  return "";
}

// ── Sections ──────────────────────────────────────────────────────────────

export type InboxGroupBy = "status" | "recent";
export type InboxBucket = "needs-you" | "working" | "unread" | "idle";

/** Loudest first: an entry takes the first of these anything inside it has. */
const LOUDNESS: InboxBucket[] = ["needs-you", "working", "unread", "idle"];

export const INBOX_SECTIONS: Record<InboxGroupBy, { id: string; label: string }[]> = {
  status: [
    { id: "needs-you", label: "Needs you" },
    { id: "unread", label: "Unread" },
    { id: "working", label: "Working" },
    { id: "idle", label: "Idle" },
  ],
  recent: [
    { id: "pinned", label: "Pinned" },
    { id: "today", label: "Today" },
    { id: "yesterday", label: "Yesterday" },
    { id: "week", label: "This week" },
    { id: "older", label: "Older" },
  ],
};

export const INBOX_SETTLE_MS = 3_000;
export const INBOX_RESORT_MS = 30_000;

/** Something newly needing the user, and pinning, are the user's business: they go at once. */
export const INBOX_RULES: Record<InboxGroupBy, PlacementRules> = {
  status: {
    settleMs: INBOX_SETTLE_MS,
    resortMs: INBOX_RESORT_MS,
    isUrgent: (_from, to) => to === "needs-you",
  },
  recent: {
    settleMs: INBOX_SETTLE_MS,
    resortMs: INBOX_RESORT_MS,
    isUrgent: (from, to) => from === "pinned" || to === "pinned",
  },
};

export function bucketOfAnim(state: AnimateState | undefined): InboxBucket {
  const status = statusOfAnim(state);
  if (status === "waiting") return "needs-you";
  if (status === "working") return "working";
  if (status === "done") return "unread";
  return "idle";
}

export function loudestBucket(buckets: Iterable<InboxBucket>): InboxBucket {
  let best = LOUDNESS.length - 1;
  for (const bucket of buckets) {
    const rank = LOUDNESS.indexOf(bucket);
    if (rank < best) best = rank;
    if (best === 0) break;
  }
  return LOUDNESS[best];
}

const DAY_MS = 24 * 60 * 60_000;

export function startOfDay(now: number): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Recent section for an entry last active at `at`. */
export function recentSection(at: number, pinned: boolean, now: number): string {
  if (pinned) return "pinned";
  const today = startOfDay(now);
  if (at >= today) return "today";
  if (at >= today - DAY_MS) return "yesterday";
  if (at >= today - 6 * DAY_MS) return "week";
  return "older";
}

export function sectionOf(
  groupBy: InboxGroupBy,
  entry: { bucket: InboxBucket; at: number; pinned: boolean },
  now: number
): string {
  return groupBy === "status" ? entry.bucket : recentSection(entry.at, entry.pinned, now);
}
