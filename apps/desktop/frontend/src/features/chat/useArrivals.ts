import { useRef } from "react";
import { justArrived } from "./arrivals";
import type { TimelineEntry } from "./timeline";

/** Well past the lift's length: a row scrolled away and back doesn't play it again. */
const FRESH_MS = 600;

/**
 * Whether a row of the conversation was only just said, to lift it in. What is there
 * when the session is shown (`ready`) is taken as read.
 */
export function useArrivals(sessionId: string, entries: TimelineEntry[], ready: boolean): (key: string) => boolean {
  const seen = useRef<{ sessionId: string; entries: TimelineEntry[] | null; keys: Set<string>; at: Map<string, number> }>({
    sessionId,
    entries: null,
    keys: new Set(),
    at: new Map(),
  });
  if (seen.current.sessionId !== sessionId) {
    seen.current = { sessionId, entries: null, keys: new Set(), at: new Map() };
  }
  const { current } = seen;
  if (ready && current.entries !== entries) {
    const keys = entries.map((entry) => entry.key);
    if (current.entries) for (const key of justArrived(current.keys, keys)) current.at.set(key, performance.now());
    for (const key of keys) current.keys.add(key);
    current.entries = entries;
  }
  return (key) => performance.now() - (current.at.get(key) ?? -Infinity) < FRESH_MS;
}
