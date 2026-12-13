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

/** Resolve a display name from a live adapter list, falling back to the registry. */
export function adapterDisplayLabel(list: AgentAdapterOption[], id: string): string {
  const hit = list.find((c) => c.id === id);
  if (hit?.name) return hit.name;
  if (!id || id === "agent") return "Default agent";
  return getProvider(id)?.label ?? id;
}
