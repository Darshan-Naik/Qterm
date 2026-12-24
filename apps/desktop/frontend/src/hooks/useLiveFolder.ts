import { useEffect, useRef } from "react";
import { createPacer } from "@/lib/pacer";
import { FsWatch } from "../../wailsjs/go/main/App";
import { EventsOn } from "../../wailsjs/runtime/runtime";

/** An agent writing without pause refreshes what is shown this often at most. */
const GAP_MS = 1_000;
/** For what the watcher leaves out (tool output, a git folder kept elsewhere). */
const SAFETY_MS = 30_000;

const listeners = new Map<string, Set<() => void>>();
let listening = false;

function onFolderChange(root: string, cb: () => void): () => void {
  if (!listening) {
    listening = true;
    EventsOn("fs:changed", (p: { path?: string }) => {
      for (const l of listeners.get(String(p?.path || "")) ?? []) l();
    });
  }
  const set = listeners.get(root) ?? new Set();
  listeners.set(root, set.add(cb));
  return () => {
    set.delete(cb);
    if (set.size === 0 && listeners.get(root) === set) listeners.delete(root);
  };
}

/**
 * Calls `refresh` when files under `root` (or its git state) change, when the
 * window comes back, and now and then in case something was missed. Where
 * changes can't be followed, every `pollMs` instead. Nothing runs while hidden.
 */
export function useLiveFolder(root: string | undefined, refresh: () => void, opts: { enabled?: boolean; pollMs: number }) {
  const { enabled = true, pollMs } = opts;
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const pacer = createPacer(() => refreshRef.current(), GAP_MS);
    const ask = () => {
      if (!document.hidden) pacer.ask();
    };
    let timer = window.setInterval(ask, pollMs);
    const follow = async () => {
      if (!root || !(await FsWatch(root).catch(() => false)) || !alive) return;
      window.clearInterval(timer);
      timer = window.setInterval(ask, Math.max(SAFETY_MS, pollMs));
    };
    void follow();
    const off = root ? onFolderChange(root, ask) : undefined;
    window.addEventListener("focus", ask);
    document.addEventListener("visibilitychange", ask);
    return () => {
      alive = false;
      off?.();
      pacer.stop();
      window.clearInterval(timer);
      window.removeEventListener("focus", ask);
      document.removeEventListener("visibilitychange", ask);
    };
  }, [root, enabled, pollMs]);
}
