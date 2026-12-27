/**
 * Mode, model and effort picked for a chat that hasn't started yet (the New
 * tab, Quick Entry). Anything left unset runs on the agent's own default.
 */
export type ChatChoices = {
  permissionMode?: string;
  model?: string;
  effort?: string;
};

const KEYS = ["permissionMode", "model", "effort"] as const;

/** Keeps only non-empty string fields; anything else reads as no choice. */
export function sanitizeChatChoices(raw: unknown): ChatChoices {
  if (!raw || typeof raw !== "object") return {};
  const out: ChatChoices = {};
  for (const key of KEYS) {
    const value = (raw as Record<string, unknown>)[key];
    if (typeof value === "string" && value.trim()) out[key] = value.trim();
  }
  return out;
}

export function hasChatChoices(choices: ChatChoices | null | undefined): boolean {
  return Boolean(choices && (choices.permissionMode || choices.model || choices.effort));
}

/** Sets or clears (empty string) one field. */
export function chooseField(
  choices: ChatChoices,
  key: "permissionMode" | "effort",
  value: string
): ChatChoices {
  const next: ChatChoices = { ...choices };
  if (value) next[key] = value;
  else delete next[key];
  return next;
}
