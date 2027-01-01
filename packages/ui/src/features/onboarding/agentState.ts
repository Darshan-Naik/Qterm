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

export type SetupAgent = { id: string; here: boolean; signedIn: boolean };

/** Signed in, then installed, then what could be installed; otherwise as they came. */
export function sortSetupAgents<T extends SetupAgent>(agents: readonly T[]): T[] {
  const rank = (a: SetupAgent) => (!a.here ? 2 : a.signedIn ? 0 : 1);
  return [...agents].sort((a, b) => rank(a) - rank(b));
}

/** Agents offered during setup: installed or essential ones, never the plain shell, ranked ready first. */
export function listSetupAgents<T extends AgentCLI>(
  clis: readonly T[] | null | undefined,
  installs: readonly AgentInstall[] | null | undefined
): Array<{ id: string; cli: T; install: AgentInstall | undefined; here: boolean; signedIn: boolean }> {
  return sortSetupAgents(
    (clis ?? [])
      .filter((c) => c.id !== "plain" && (c.available || c.installed || c.essential))
      .map((cli) => {
        const install = installs?.find((i) => i.adapterId === cli.id);
        return {
          id: cli.id,
          cli,
          install,
          here: onboardingAgentState(cli, install).state !== "missing",
          signedIn: install?.authStatus === "connected",
        };
      })
  );
}

/**
 * The agent new sessions will start with: the one picked, else the default if
 * it is signed in, else the first that is, else whatever is here. "" for none.
 */
export function setupAgentPick(agents: readonly SetupAgent[], picked: string, defaultId: string): string {
  const here = agents.filter((a) => a.here);
  const signedIn = here.filter((a) => a.signedIn);
  const pick =
    here.find((a) => a.id === picked) ?? signedIn.find((a) => a.id === defaultId) ?? signedIn[0] ?? here[0];
  return pick?.id ?? "";
}
