import { machineOfPath, type Machine } from "@/lib/machineNames";
import { useAwayMachine } from "@/lib/machines";
import { useUI } from "@/store/ui";

/** The machine a session runs on, "" for this computer. */
export const useSessionMachine = (sessionId: string): string =>
  useUI((s) => machineOfPath(s.sessions.find((x) => x.id === sessionId)?.cwd));

/** The machine a session runs on, while it can't be reached. */
export const useSessionAway = (sessionId: string): Machine | undefined => useAwayMachine(useSessionMachine(sessionId));
