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

/** One row in a picker list. */
export type QuickEntryOption = {
  id: string;
  label: string;
  hint?: string;
  /** A project's colour, for its dot. */
  color?: string;
  checked?: boolean;
  /** Can't be picked now; the hint says why. */
  disabled?: boolean;
  /** Belongs to the row above it: a project's worktree. */
  nested?: boolean;
  /** The parent project's id and name, when `nested`. */
  parentId?: string;
  parentName?: string;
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
      color: p.color,
      nested: true,
      parentId: p.id,
      parentName: p.name,
      checked: p.id === place.projectId && w.path === worktree,
    })),
  ]);
}

/** Filters projects and worktrees by project or worktree name. */
export function filterPlaceOptions(options: readonly QuickEntryOption[], query: string): QuickEntryOption[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...options];
  return options.filter(
    (o) => o.label.toLowerCase().includes(needle) || (o.parentName?.toLowerCase().includes(needle) ?? false)
  );
}

/** Reads a pick from `placeOptions`. */
export function pickPlace(optionId: string): QuickEntryPlace {
  const [projectId = "", worktree = ""] = optionId.split("\n");
  return { projectId, worktree };
}
