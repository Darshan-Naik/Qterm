import { useSyncExternalStore } from "react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { useAppExtensions } from "./store";

// Bumped when an extension says its line notes changed (editor.refresh), so
// open viewers ask again for the line in front.
let refreshes = 0;
const listeners = new Set<() => void>();
let wired = false;

function subscribe(listener: () => void): () => void {
  if (!wired) {
    wired = true;
    EventsOn("appext:line-notes-changed", () => {
      refreshes += 1;
      for (const l of listeners) l();
    });
  }
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const getRefreshes = (): number => refreshes;

export function useLineNotesRefresh(): number {
  return useSyncExternalStore(subscribe, getRefreshes, getRefreshes);
}

/** Whether a running extension writes line notes, so viewers only ask then. */
export function useLineNotesOn(): boolean {
  const extensions = useAppExtensions();
  return extensions.some(
    (e) =>
      e.enabled &&
      !!e.contributes?.editor?.lineNotes &&
      e.granted.includes("files:read") &&
      e.background === "running"
  );
}
