import { Call } from "@wailsio/runtime";

/** Whether an agent's own command-line tool is on this machine. */
export type AgentInstall = {
  adapterId: string;
  installed: boolean;
  command?: string;
  /** Whether its local sign-in was found, when the check can tell. */
  authStatus?: "connected" | "not-signed-in" | "unknown";
  authDetail?: string;
};

/** The bits of a listed agent CLI an install check falls back on. */
export type AgentInstallFallback = { id: string; available?: boolean; installed?: boolean };

export const AGENT_INSTALLS_CHANGED = "agent-installs:changed";

/** Asks main; null when this build can't tell (then the CLI list decides). */
export async function fetchAgentInstalls(fresh = false): Promise<AgentInstall[] | null> {
  try {
    const raw = await Call.ByName("main.App.AgentCLIInstalls", fresh);
    return Array.isArray(raw) ? (raw as AgentInstall[]) : null;
  } catch {
    return null;
  }
}

/**
 * Installed per the install check, else per the CLI list (found on PATH or
 * already connected). Unknown counts as installed: nothing is held back on a guess.
 */
export function isAgentInstalled(
  installs: readonly AgentInstall[] | null | undefined,
  cli: AgentInstallFallback | undefined
): boolean {
  if (!cli) return true;
  const hit = installs?.find((i) => i.adapterId === cli.id);
  if (hit) return hit.installed;
  if (cli.available === undefined && cli.installed === undefined) return true;
  return Boolean(cli.available || cli.installed);
}

/** Starts the agent's installer in a terminal; its session id, or null if unsupported. */
export async function runAgentInstaller(adapterId: string): Promise<string | null> {
  try {
    const id = await Call.ByName("main.App.RunAgentCLIInstaller", adapterId);
    return typeof id === "string" && id ? id : null;
  } catch {
    return null;
  }
}
