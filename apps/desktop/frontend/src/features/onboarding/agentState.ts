import type { AgentInstall } from "../../lib/agentInstalls.ts";
import type { AgentCLI } from "../../lib/providers.ts";

type OnboardingAgent = Pick<AgentCLI, "available" | "installed" | "integrated">;

/** Where an agent stands during setup, and that in a word or two. */
export function onboardingAgentState(
  cli: OnboardingAgent,
  install: Pick<AgentInstall, "installed" | "authStatus"> | undefined
): { state: "ready" | "signed-out" | "connect" | "missing"; detail: string } {
  const here = install?.installed ?? Boolean(cli.available || cli.installed);
  if (!here) return { state: "missing", detail: "Not installed" };
  const signedOut = install?.authStatus === "not-signed-in";
  // Qterm keeps nothing in some agents: those work as they are.
  if (cli.integrated && !cli.installed) return { state: "connect", detail: signedOut ? "Not signed in" : "" };
  if (signedOut) return { state: "signed-out", detail: "Not signed in" };
  return { state: "ready", detail: cli.integrated ? "Connected" : "Ready" };
}
