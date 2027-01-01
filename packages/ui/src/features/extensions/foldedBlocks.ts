import { useSyncExternalStore } from "react";
import { readDeviceList, writeDeviceJSON } from "@/lib/deviceStore";

// Which sidebar blocks are folded away, by `${extensionId}:${viewId}`. Kept
// per device, for blocks on either side.
const KEY = "qterm.extensionBlocksFolded";
let folded = readDeviceList(KEY);
const listeners = new Set<() => void>();

export function toggleBlockFolded(key: string) {
  folded = folded.includes(key) ? folded.filter((k) => k !== key) : [...folded, key];
  writeDeviceJSON(KEY, folded);
  for (const l of listeners) l();
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

export function useBlockFolded(key: string): boolean {
  const read = () => folded.includes(key);
  return useSyncExternalStore(subscribe, read, read);
}
