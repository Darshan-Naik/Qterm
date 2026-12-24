import {
  chooseField,
  chooseModel,
  resolveChoiceModel,
  sanitizeChatChoices,
  type ChatChoiceModel,
  type ChatChoices,
} from "../chat/chatChoices.ts";

/** What the box remembers on this device: the last agent and its choices. */
export type QuickEntryMemory = {
  agent?: string;
  /** Mode, model and effort per agent id. */
  choices: Record<string, ChatChoices>;
};

export function sanitizeQuickEntryMemory(raw: unknown): QuickEntryMemory {
  const out: QuickEntryMemory = { choices: {} };
  if (!raw || typeof raw !== "object") return out;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.agent === "string" && obj.agent) out.agent = obj.agent;
  if (obj.choices && typeof obj.choices === "object") {
    for (const [id, value] of Object.entries(obj.choices as Record<string, unknown>)) {
      const clean = sanitizeChatChoices(value);
      if (Object.keys(clean).length) out.choices[id] = clean;
    }
  }
  return out;
}

/** The remembered agent if still offered, else the default, else the first. */
export function resolveQuickEntryAgent(
  offered: readonly string[],
  remembered: string | undefined,
  fallback: string | undefined
): string | null {
  if (remembered && offered.includes(remembered)) return remembered;
  if (fallback && offered.includes(fallback)) return fallback;
  return offered[0] ?? null;
}

/** One row in a picker list. A change of section draws a divider. */
export type QuickEntryOption = {
  id: string;
  label: string;
  hint?: string;
  /** A project's colour, for its dot. */
  color?: string;
  checked?: boolean;
  section?: string;
};

const MODEL_PREFIX = "model:";
const EFFORT_PREFIX = "effort:";

/** Model and effort as one list: the models, then the chosen model's levels. */
export function modelEffortOptions(
  models: readonly (ChatChoiceModel & { label: string })[],
  choices: ChatChoices,
  effortLabel: (level: string) => string
): QuickEntryOption[] {
  const model = resolveChoiceModel(models, choices);
  return [
    ...models.map((m) => ({
      id: `${MODEL_PREFIX}${m.id}`,
      label: m.label,
      checked: m.id === model?.id,
      section: "model",
    })),
    ...(model?.efforts ?? []).map((level) => ({
      id: `${EFFORT_PREFIX}${level}`,
      label: effortLabel(level),
      checked: level === choices.effort,
      section: "effort",
    })),
  ];
}

/** Applies a pick from `modelEffortOptions`; unknown ids change nothing. */
export function pickModelEffort(
  models: readonly ChatChoiceModel[],
  choices: ChatChoices,
  optionId: string
): ChatChoices {
  if (optionId.startsWith(EFFORT_PREFIX)) {
    return chooseField(choices, "effort", optionId.slice(EFFORT_PREFIX.length));
  }
  const model = models.find((m) => `${MODEL_PREFIX}${m.id}` === optionId);
  return model ? chooseModel(choices, model) : choices;
}
