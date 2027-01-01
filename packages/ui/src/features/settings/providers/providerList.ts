import { matchProviders } from "../../../components/agent/matchProviders.ts";
import type { AgentCLI } from "../../../lib/providers.ts";

export type ProviderFilter = "all" | "installed" | "chat";

export const PROVIDER_FILTERS: readonly { value: ProviderFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "installed", label: "Installed" },
  { value: "chat", label: "Chat view" },
];

type Options = {
  query: string;
  filter: ProviderFilter;
  disabled: Readonly<Record<string, boolean>>;
  defaultId: string;
};

export const isHere = (cli: AgentCLI) => Boolean(cli.available || cli.installed);

/**
 * The agents on this machine (the default first, switched-off ones last) and
 * the ones that could be installed (the well-known first).
 */
export function splitProviders(clis: readonly AgentCLI[], { query, filter, disabled, defaultId }: Options) {
  const matching = matchProviders(
    clis.filter((c) => c.id !== "plain" && (filter !== "chat" || c.features?.chat)),
    query
  );
  const rank = (c: AgentCLI) => (c.id === defaultId ? 0 : disabled[c.id] ? 2 : 1);
  const here = matching.filter(isHere).sort((a, b) => rank(a) - rank(b));
  const known = (c: AgentCLI) => (c.essential ? 0 : c.featured ? 1 : 2);
  const missing =
    filter === "installed" ? [] : matching.filter((c) => !isHere(c)).sort((a, b) => known(a) - known(b));
  return { here, missing };
}

/** What an agent can do in the app, in a few words each. */
export function providerAbilities(cli: AgentCLI): string[] {
  const f = cli.features ?? {};
  return [
    f.chat ? "Chat" : "Terminal only",
    f.resume && "Resume",
    f.fork && "Fork",
    f.appTools && "Bots and orchestrators",
  ].filter((x): x is string => Boolean(x));
}
