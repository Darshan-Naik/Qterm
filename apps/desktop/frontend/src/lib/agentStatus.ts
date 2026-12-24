import type { AgentInstall } from "./agentInstalls.ts";

export type AgentStatusTone = "ok" | "warn" | "muted";

/** An agent's state in two or three words. */
export function agentStatus(
  installed: boolean,
  install: Pick<AgentInstall, "authStatus" | "authDetail"> | undefined
): { label: string; tone: AgentStatusTone } {
  if (!installed) return { label: "Not installed", tone: "warn" };
  if (install?.authStatus === "connected") return { label: install.authDetail ? `Signed in · ${install.authDetail}` : "Signed in", tone: "ok" };
  if (install?.authStatus === "not-signed-in") return { label: "Not signed in", tone: "warn" };
  return { label: "Installed", tone: "muted" };
}
