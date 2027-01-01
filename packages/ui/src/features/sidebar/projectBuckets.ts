import type { ProjectGroupInfo, ProjectInfo, SessionInfo } from "../../store/types.ts";
import { collectNodeIds, groupProjectSessions } from "./groupProjectSessions.ts";
import { isMachineHome } from "../../lib/machineNames.ts";
import { isScheduleRun } from "./scheduleSessions.ts";

export type ProjectBucket = {
  key: string;
  label: string | null;
  group: ProjectGroupInfo | null;
  projects: ProjectInfo[];
};

/**
 * Projects as the tree lists them: this computer's under their groups and then
 * those in none, and after them each machine's, its Home first.
 */
export function projectBuckets(
  projects: readonly ProjectInfo[],
  groups: readonly ProjectGroupInfo[]
): ProjectBucket[] {
  const byGroup = new Map<string, ProjectInfo[]>();
  for (const project of projects) {
    const key = project.groupId || "";
    byGroup.set(key, [...(byGroup.get(key) ?? []), project]);
  }
  const own = groups.filter((g) => !g.machine);
  const machines = groups.flatMap((group): ProjectBucket[] => {
    if (!group.machine) return [];
    const there = byGroup.get(group.id) ?? [];
    byGroup.delete(group.id);
    const homeFirst = [...there.filter((p) => isMachineHome(p.id)), ...there.filter((p) => !isMachineHome(p.id))];
    return [{ key: group.id, label: group.name, group, projects: homeFirst }];
  });
  const out: ProjectBucket[] = own.map((group) => {
    const own = byGroup.get(group.id) ?? [];
    byGroup.delete(group.id);
    return { key: group.id, label: group.name, group, projects: own };
  });
  const ungrouped = byGroup.get("") ?? [];
  byGroup.delete("");
  // A group that is gone still shows its projects, under no name.
  for (const [key, list] of byGroup) out.push({ key, label: null, group: null, projects: list });
  if (ungrouped.length > 0 || out.length === 0) {
    out.push({ key: "", label: null, group: null, projects: ungrouped });
  }
  return [...out, ...machines];
}

/** What is folded with everything on this computer: a machine's is its group's id. */
export const THIS_MAC_KEY = "machine:";

/** One computer's projects. */
export type ProjectSection = { key: string; machine: string | null; name: string; buckets: ProjectBucket[] };

/** The tree by computer, this one first. With no machines there is just this one. */
export function projectSections(buckets: readonly ProjectBucket[]): ProjectSection[] {
  const here = buckets.filter((b) => !b.group?.machine);
  return [
    { key: THIS_MAC_KEY, machine: null, name: "This Mac", buckets: here },
    ...buckets.flatMap((b) =>
      b.group?.machine ? [{ key: b.key, machine: b.group.machine, name: b.group.name, buckets: [b] }] : []
    ),
  ];
}

/** Projects from top to bottom, for shortcuts that count them. */
export function projectsInOrder(
  projects: readonly ProjectInfo[],
  groups: readonly ProjectGroupInfo[]
): ProjectInfo[] {
  return projectBuckets(projects, groups).flatMap((bucket) => bucket.projects);
}

/** One project's sessions from top to bottom: schedules' runs, its own checkout's, then each worktree's. */
export function sessionsInOrder(sessions: readonly SessionInfo[], projectPath: string): SessionInfo[] {
  const byId = new Map(sessions.map((s) => [s.id, s]));
  const { roots, worktrees } = groupProjectSessions([...sessions], projectPath);
  const ran = roots.filter((node) => isScheduleRun(node.session));
  const own = roots.filter((node) => !isScheduleRun(node.session));
  return [...collectNodeIds([...ran, ...own]), ...worktrees.flatMap((w) => collectNodeIds(w.roots))].flatMap(
    (id) => byId.get(id) ?? []
  );
}

/** The id one step from `current`, around the ends. From elsewhere, the first or last. */
export function stepThrough(ids: readonly string[], current: string | null, dir: number): string | null {
  if (ids.length === 0) return null;
  const at = current ? ids.indexOf(current) : -1;
  if (at < 0) return dir > 0 ? ids[0] : ids[ids.length - 1];
  return ids[(at + dir + ids.length) % ids.length];
}

/**
 * The session to show on going to a project: the one last active among those
 * already open in a tab, else the last active one.
 */
export function landingSession(
  sessions: readonly SessionInfo[],
  openIds: ReadonlySet<string>,
  activeAt: Readonly<Record<string, number>>
): SessionInfo | null {
  const at = (s: SessionInfo) => activeAt[s.id] ?? (Date.parse(s.createdAt ?? "") || 0);
  const open = sessions.filter((s) => openIds.has(s.id));
  return (open.length > 0 ? open : [...sessions]).reduce<SessionInfo | null>(
    (best, s) => (!best || at(s) >= at(best) ? s : best),
    null
  );
}
