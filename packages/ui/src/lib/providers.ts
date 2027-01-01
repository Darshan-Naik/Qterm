/**
 * Pure registry of agent CLI providers, for names and labels outside React.
 *
 * Main owns the list and everything known about each agent; what it sends is
 * registered as it arrives (see `registerAgentCLIs`). The few below are here
 * for their aliases and so their names are right before the first answer.
 */

export type ProviderDescriptor = {
  /** Canonical adapter ID matching the backend `agentcli` registry. */
  id: string;
  /** Human-readable provider name. */
  label: string;
  /** Short one-line description shown in Settings > Providers. */
  description?: string;
  /** Exact normalized aliases that map to this provider. */
  aliases?: readonly string[];
  /** Normalized prefixes that map to this provider (e.g. "claude-code" → "claude"). */
  prefixes?: readonly string[];
  /** Fallback CLI command to authenticate when an error fix omits one. */
  signInCommand?: string;
};

const BUILTIN_PROVIDERS: readonly ProviderDescriptor[] = [
  {
    id: "claude",
    label: "Claude Code",
    prefixes: ["claude"],
  },
  {
    id: "codex",
    label: "Codex",
    prefixes: ["codex"],
  },
  {
    id: "agy",
    label: "Antigravity",
    aliases: ["antigravity"],
    prefixes: ["agy"],
  },
  {
    id: "gemini",
    label: "Gemini CLI",
    prefixes: ["gemini"],
  },
  {
    id: "cursor",
    label: "Cursor Agent",
    prefixes: ["cursor"],
  },
  {
    id: "grok",
    label: "Grok Build",
    prefixes: ["grok"],
  },
];

const providers = new Map<string, ProviderDescriptor>();
for (const desc of BUILTIN_PROVIDERS) {
  providers.set(desc.id, desc);
}

/** Register or override a provider descriptor at runtime (e.g. from extensions). */
export function registerProvider(desc: ProviderDescriptor): void {
  const id = normalizeKey(desc.id);
  if (!id) return;
  providers.set(id, { ...desc, id });
}

/** What main says about one agent CLI. */
export type AgentCLI = {
  id: string;
  name: string;
  available?: boolean;
  installed?: boolean;
  path?: string;
  version?: string;
  expectedVersion?: string;
  outdated?: boolean;
  /** Qterm keeps hooks or a plugin in this CLI. */
  integrated?: boolean;
  description?: string;
  homepage?: string;
  /** Listed before the rest of the catalog. */
  featured?: boolean;
  /** Offered even on a machine with no agent installed. */
  essential?: boolean;
  signInCommand?: string;
  /** Set when it can be signed out without asking anything. */
  signOutCommand?: string;
  installCommand?: string;
  /** The permission modes its chats can be in. Absent for all. */
  permissionModes?: string[] | null;
  features?: {
    chat?: boolean;
    resume?: boolean;
    fork?: boolean;
    history?: boolean;
    /** Its chat gets the app's own tools, which bots and orchestrators work through. */
    appTools?: boolean;
    /** Takes the user's standing instructions in a terminal too. */
    terminalInstructions?: boolean;
    /** Can be signed in to several accounts at once. */
    accounts?: boolean;
  };
};

/** Take in the agents main lists, keeping the aliases of those already known. */
export function registerAgentCLIs(list: readonly AgentCLI[] | null | undefined): void {
  for (const cli of list ?? []) {
    if (!cli.id || cli.id === "plain") continue;
    const known = providers.get(normalizeKey(cli.id));
    registerProvider({
      ...known,
      id: cli.id,
      label: known?.label ?? (cli.name || cli.id),
      description: cli.description || known?.description,
      signInCommand: cli.signInCommand || known?.signInCommand,
    });
  }
}

/**
 * The agents a picker offers: installed here and not switched off. On a
 * machine with none, the essential ones, so there is something to install.
 */
export function agentsInUse<T extends AgentCLI>(
  list: readonly T[] | null | undefined,
  disabled: Readonly<Record<string, boolean>> | null | undefined
): T[] {
  const enabled = (list ?? []).filter((c) => c.id && c.id !== "plain" && !disabled?.[c.id]);
  const here = enabled.filter((c) => c.available || c.installed);
  return here.length > 0 ? here : enabled.filter((c) => c.essential);
}

/** Return all registered provider descriptors in registration order. */
export function listProviders(): ProviderDescriptor[] {
  return Array.from(providers.values());
}

function normalizeKey(raw: string): string {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-");
}

/** Map any raw adapter ID, alias, or CLI binary name to its canonical provider ID. */
export function normalizeProviderId(raw: string): string {
  const key = normalizeKey(raw);
  if (!key) return "";
  if (providers.has(key)) return key;
  for (const desc of providers.values()) {
    if (desc.aliases?.includes(key)) return desc.id;
    if (desc.prefixes?.some((prefix) => key.startsWith(prefix))) return desc.id;
  }
  return key;
}

/** Look up a provider's descriptor by canonical ID or alias. */
export function getProvider(id: string): ProviderDescriptor | undefined {
  const canonical = normalizeProviderId(id);
  return canonical ? providers.get(canonical) : undefined;
}

/** Display label for a provider ID, falling back cleanly for unknown/shell sessions. */
export function providerLabel(id: string): string {
  const hit = getProvider(id);
  if (hit) return hit.label;
  return id ? "Agent" : "Terminal";
}

/** One-line description for Settings > Providers. */
export function providerDescription(id: string): string | undefined {
  return getProvider(id)?.description;
}

/** Fallback sign-in shell command for a provider, if any. */
export function providerSignInCommand(id: string): string | undefined {
  return getProvider(id)?.signInCommand;
}

/** Resolve a display name from a live adapter list, falling back to the registry. */
export function adapterDisplayLabel(list: readonly { id: string; name?: string }[], id: string): string {
  const hit = list.find((c) => c.id === id);
  if (hit?.name) return hit.name;
  if (!id || id === "agent") return "Default agent";
  return getProvider(id)?.label ?? id;
}
