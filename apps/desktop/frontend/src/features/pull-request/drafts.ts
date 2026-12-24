import { useCallback, useSyncExternalStore } from "react";

// What is being written on pull requests: the comment box and each thread's
// reply. Kept outside the panel, which drops what it isn't showing, so looking
// at the files or closing it doesn't throw a half-written comment away.

const drafts = new Map<string, string>();
const listeners = new Set<() => void>();

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/** Like useState(""), but found again by its key. slot is "comment" or a thread's id. */
export function usePRDraft(path: string, number: number, slot: string): [string, (text: string) => void] {
  const key = `${path}#${number}:${slot}`;
  const text = useSyncExternalStore(subscribe, () => drafts.get(key) ?? "");
  const setText = useCallback(
    (next: string) => {
      if (next) drafts.set(key, next);
      else drafts.delete(key);
      for (const cb of listeners) cb();
    },
    [key],
  );
  return [text, setText];
}
