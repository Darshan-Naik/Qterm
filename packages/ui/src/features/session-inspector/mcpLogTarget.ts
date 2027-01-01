import { useSyncExternalStore } from "react";

/** The tool server whose connection log is open. */
export type McpLogTarget = {
  sessionId: string;
  projectId: string;
  adapterId: string;
  /** The agent's own name for it, and what the user knows it by. */
  server: string;
  label: string;
};

let current: McpLogTarget | null = null;
const listeners = new Set<() => void>();

function set(next: McpLogTarget | null) {
  current = next;
  for (const listener of listeners) listener();
}

export const openMcpLog = (target: McpLogTarget) => set(target);
export const closeMcpLog = () => set(null);

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useMcpLogTarget(): McpLogTarget | null {
  return useSyncExternalStore(subscribe, () => current);
}
