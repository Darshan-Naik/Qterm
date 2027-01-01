import { PROJECT_RAIL_EXPAND_AT } from "../../store/defaults.ts";

/** Up to two letters for a project tile: initials of its first words, or its first two letters. */
export function projectInitials(name: string): string {
  const words = (name || "").split(/[\s\-_./]+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

/** A wide rail names its projects beside their tiles. */
export function railShowsNames(width: number): boolean {
  return width >= PROJECT_RAIL_EXPAND_AT;
}

/**
 * The project the one-project column shows: the active scope when it is a
 * known project, otherwise Home (`homeId`).
 */
export function currentRailProject(
  activeScope: string,
  projectIds: readonly string[],
  homeId: string
): string {
  return projectIds.includes(activeScope) ? activeScope : homeId;
}
