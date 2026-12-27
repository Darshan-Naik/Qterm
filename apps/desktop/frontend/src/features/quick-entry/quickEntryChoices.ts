import {
  chooseField,
  chooseModel,
  resolveChoiceModel,
  type ChatChoiceModel,
  type ChatChoices,
} from "../chat/chatChoices.ts";

/** The agent last sent to from the box on this device, from whatever is stored. "" for none. */
export function storedAgent(raw: unknown): string {
  const agent = raw && typeof raw === "object" ? (raw as { agent?: unknown }).agent : undefined;
  return typeof agent === "string" ? agent : "";
}

/** The project to start on: the one last sent to, else the one open in the app, else the first. */
export function resolveQuickEntryProject(
  known: readonly string[],
  last: string | null,
  active: string | undefined
): string | null {
  return [last, active].find((id) => !!id && known.includes(id)) ?? known[0] ?? null;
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
  const effort = choices.effort || model?.defaultEffort;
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
      checked: level === effort,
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
