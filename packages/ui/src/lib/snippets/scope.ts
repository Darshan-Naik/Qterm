// A snippet is global or tied to one project. In a project, its own
// snippets come first, then the global ones; other projects' are hidden.

type Scoped = { projectId?: string };

export function snippetApplies(snippet: Scoped, projectId: string | null | undefined): boolean {
  return !snippet.projectId || snippet.projectId === projectId;
}

export function snippetsFor<T extends Scoped>(snippets: readonly T[], projectId: string | null | undefined): T[] {
  const own = projectId ? snippets.filter((s) => s.projectId === projectId) : [];
  return [...own, ...snippets.filter((s) => !s.projectId)];
}
