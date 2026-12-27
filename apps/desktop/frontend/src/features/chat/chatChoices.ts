/**
 * Mode, model and effort picked for a chat that hasn't started yet (the New
 * tab, Quick Entry). Anything left unset runs on the agent's own default.
 */
export type ChatChoices = {
  permissionMode?: string;
  model?: string;
  effort?: string;
};

/** The bits of a model a choice depends on. */
export type ChatChoiceModel = { id: string; efforts?: string[]; defaultEffort?: string };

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

/**
 * Picks a model. An effort level the new model doesn't offer would be
 * refused, so it is dropped; an empty id goes back to the agent's default.
 */
export function chooseModel(choices: ChatChoices, model: ChatChoiceModel | null): ChatChoices {
  const next: ChatChoices = { ...choices };
  if (!model || !model.id) {
    delete next.model;
  } else {
    next.model = model.id;
  }
  const efforts = model?.efforts ?? [];
  if (next.effort && model && !efforts.includes(next.effort)) delete next.effort;
  return next;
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

/** The model a choice resolves to: the picked one, else the agent's first. */
export function resolveChoiceModel<T extends ChatChoiceModel>(
  models: readonly T[],
  choices: ChatChoices
): T | undefined {
  if (choices.model) return models.find((m) => m.id === choices.model);
  return models[0];
}
