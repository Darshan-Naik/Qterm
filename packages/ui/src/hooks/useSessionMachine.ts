import { machineOfPath } from "@/lib/machineNames";
import { useUI } from "@/store/ui";

/** The machine a session runs on, "" for this computer. */
export const useSessionMachine = (sessionId: string): string =>
  useUI((s) => machineOfPath(s.sessions.find((x) => x.id === sessionId)?.cwd));
