import type { ProviderUpdate } from "./types.ts";

/** What each agent was last warned about, by id. */
export type PromptedVersions = Record<string, string>;

/** The pair a warning is about: it is said once for each. */
export function versionPair(p: ProviderUpdate): string {
  return `${p.currentVersion}:${p.minVersion}`;
}

/**
 * Agents whose CLI is older than the app needs, checked since `since` (an
 * older answer may be about a version that has been updated since) and not
 * warned about yet. One already on the newest its channel offers is left
 * alone: there is nothing the user could do.
 */
export function agentsToPrompt(
  list: ProviderUpdate[],
  prompted: PromptedVersions,
  since: number,
): ProviderUpdate[] {
  return list.filter(
    (p) =>
      p.enabled &&
      p.installed &&
      p.status === "required-update" &&
      !!p.currentVersion &&
      !!p.minVersion &&
      p.latestVersion !== p.currentVersion &&
      p.run.status !== "running" &&
      p.run.status !== "queued" &&
      (p.checkedAt ?? 0) >= since &&
      prompted[p.adapterId] !== versionPair(p),
  );
}
