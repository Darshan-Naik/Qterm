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
  /** Belongs to the row above it: a project's worktree. */
  nested?: boolean;
};

export type QuickEntryWorktree = { path: string; branch: string };

/** Each project's linked worktrees; null until they have been read. */
export type QuickEntryWorktrees = Record<string, QuickEntryWorktree[]> | null;

/** Where the session will run: "" for `worktree` is the project's own folder. */
export type QuickEntryPlace = { projectId: string | null; worktree: string };

export function worktreeLabel(w: QuickEntryWorktree): string {
  return w.branch || w.path.split("/").pop() || w.path;
}

/**
 * The worktree picked, while the project still has it. Before the list is in
 * it is taken at its word: sending to the project's own folder instead would
 * be the wrong checkout.
 */
export function currentWorktree(known: QuickEntryWorktrees, place: QuickEntryPlace): QuickEntryWorktree | null {
  if (!place.worktree || !place.projectId) return null;
  if (!known) return { path: place.worktree, branch: "" };
  return known[place.projectId]?.find((w) => w.path === place.worktree) ?? null;
}

const placeId = (projectId: string, worktree: string) => (worktree ? `${projectId}\n${worktree}` : projectId);

/** Projects, each followed by its worktrees. */
export function placeOptions(
  projects: readonly { id: string; name: string; color?: string }[],
  known: QuickEntryWorktrees,
  place: QuickEntryPlace
): QuickEntryOption[] {
  const worktree = currentWorktree(known, place)?.path ?? "";
  return projects.flatMap((p) => [
    { id: p.id, label: p.name, color: p.color, checked: p.id === place.projectId && !worktree },
    ...(known?.[p.id] ?? []).map((w) => ({
      id: placeId(p.id, w.path),
      label: worktreeLabel(w),
      nested: true,
      checked: p.id === place.projectId && w.path === worktree,
    })),
  ]);
}

/** Reads a pick from `placeOptions`. */
export function pickPlace(optionId: string): QuickEntryPlace {
  const [projectId = "", worktree = ""] = optionId.split("\n");
  return { projectId, worktree };
}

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
