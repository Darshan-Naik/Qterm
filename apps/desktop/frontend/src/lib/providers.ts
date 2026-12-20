/**
 * Pure, extensible registry of agent CLI providers.
 *
 * Keeps all vendor metadata (display labels, aliases, descriptions, and
 * fallback sign-in commands) in one place so UI components and hooks stay
 * provider-agnostic and open to new adapters without scattered switches.
 */

export type ProviderDescriptor = {
  /** Canonical adapter ID matching the backend `agentcli` registry. */
  id: string;
  /** Human-readable provider name. */
  label: string;
  /** Short one-line description shown in Settings > Providers. */
  description: string;
  /** Exact normalized aliases that map to this provider. */
  aliases?: readonly string[];
  /** Normalized prefixes that map to this provider (e.g. "claude-code" → "claude"). */
  prefixes?: readonly string[];
  /** Fallback CLI command to authenticate when an error fix omits one. */
  signInCommand?: string;
};

export type AgentAdapterOption = {
  id: string;
  name: string;
  installed?: boolean;
  available?: boolean;
  features?: { chat?: boolean };
};

/** The parts of a listed agent CLI that describe it. */
export type DescribedAdapter = {
  id: string;
  name: string;
  description?: string;
  signInCommand?: string;
};

const BUILTIN_PROVIDERS: readonly ProviderDescriptor[] = [
  {
    id: "claude",
    label: "Claude Code",
    description: "Anthropic Claude Code CLI with chat, resume, and session forking.",
    prefixes: ["claude"],
    signInCommand: "claude auth login",
  },
  {
    id: "codex",
    label: "Codex",
    description: "OpenAI Codex CLI with chat and session resume.",
    prefixes: ["codex"],
    signInCommand: "codex login",
  },
  {
    id: "agy",
    label: "Antigravity",
    description: "Antigravity CLI over ACP with native chat streaming.",
    aliases: ["antigravity"],
    prefixes: ["agy"],
    signInCommand: "sh -c 'agy; agy login --status'",
  },
  {
    id: "gemini",
    label: "Gemini CLI",
    description: "Google Gemini CLI with chat and session resume.",
    prefixes: ["gemini"],
  },
  {
    id: "cursor",
    label: "Cursor Agent",
    description: "Cursor Agent CLI with chat and session resume.",
    prefixes: ["cursor"],
  },
  {
    id: "grok",
    label: "Grok Build",
    description: "xAI Grok CLI with chat and session resume.",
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

/**
 * Register providers the app learned from main (its catalog of agent CLIs).
 * Built-in descriptors win: only ids not known yet are added.
 */
export function registerListedProviders(list: readonly DescribedAdapter[] | null | undefined): void {
  for (const item of list ?? []) {
    const id = normalizeKey(item.id);
    if (!id || id === "plain" || providers.has(id)) continue;
    providers.set(id, {
      id,
      label: item.name || item.id,
      description: item.description ?? "",
      signInCommand: item.signInCommand || undefined,
    });
  }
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

/** Filter adapter list down to installed agent providers (never plain shell). */
export function filterInstalledAdapters<T extends AgentAdapterOption>(list: T[] | null | undefined): T[] {
  return (list || []).filter((item) => item.id !== "plain" && Boolean(item.installed));
}

/** Installed agent providers that have a chat view, for work that runs in one. */
export function filterChatAdapters<T extends AgentAdapterOption>(list: T[] | null | undefined): T[] {
  return filterInstalledAdapters(list).filter((item) => Boolean(item.features?.chat));
}

/** Resolve a display name from a live adapter list, falling back to the registry. */
export function adapterDisplayLabel(list: AgentAdapterOption[], id: string): string {
  const hit = list.find((c) => c.id === id);
  if (hit?.name) return hit.name;
  if (!id || id === "agent") return "Default agent";
  return getProvider(id)?.label ?? id;
}

/** Offered on a fresh machine with no agent installed yet, so a picker still has something to install. */
export const CORE_PROVIDER_IDS: ReadonlySet<string> = new Set(["claude", "codex", "agy"]);

/**
 * Agents a picker offers: the installed ones. With none installed, the core
 * agents instead, so the user can pick one and install it from there.
 */
export function filterActiveProviders<T extends { id: string; installed: boolean }>(
  list: readonly T[] | null | undefined
): T[] {
  const agents = (list || []).filter((item) => item.id !== "plain");
  const installed = agents.filter((item) => item.installed);
  if (installed.length > 0) return installed;
  return agents.filter((item) => CORE_PROVIDER_IDS.has(item.id));
}

export type ProviderStatusTone = "connected" | "installed" | "unauthenticated" | "missing";

export type ProviderStatus = { tone: ProviderStatusTone; label: string };

/** The bits of an install check a provider's status reads. */
export type ProviderStatusInput = {
  installed: boolean;
  authStatus?: "connected" | "not-signed-in" | "unknown";
  authDetail?: string;
};

/** One-word status for a provider row. Unknown counts as installed. */
export function providerStatus(install: ProviderStatusInput | undefined): ProviderStatus {
  if (!install) return { tone: "installed", label: "Installed" };
  if (!install.installed) return { tone: "missing", label: "Not installed" };
  if (install.authStatus === "connected") {
    return {
      tone: "connected",
      label: install.authDetail ? `Connected · ${install.authDetail}` : "Connected",
    };
  }
  if (install.authStatus === "not-signed-in") return { tone: "unauthenticated", label: "Not signed in" };
  return { tone: "installed", label: "Installed" };
}
