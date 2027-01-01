import { useMemo } from "react";
import { FolderGit2, GitBranch } from "lucide-react";
import { asWorktrees } from "@/features/git/types";
import { basename, fuzzySearch, type FuzzyKey } from "@/lib/fuzzy";
import { goToProject, goToWorktree } from "@/lib/goToProject";
import { useGitWorktrees } from "@/queries";
import type { ProjectInfo } from "@/store/ui";
import { CrumbEmpty } from "./CrumbEmpty";
import { CrumbItem } from "./CrumbItem";

type Checkout = { path: string; name: string; main: boolean };

const KEYS: readonly FuzzyKey<Checkout>[] = [{ text: (c) => c.name }, { text: (c) => c.path, weight: 0.5 }];

/** A project's checkouts: its own folder and its worktrees. */
export function CrumbWorktrees({
  query,
  project,
  currentPath,
  onPicked,
}: {
  query: string;
  project: ProjectInfo;
  currentPath: string;
  onPicked: () => void;
}) {
  const { data } = useGitWorktrees(project.path, true);
  const checkouts = useMemo<Checkout[]>(
    () => [
      { path: project.path, name: project.name, main: true },
      ...asWorktrees(data)
        .filter((w) => !w.main && !w.prunable && !!w.path)
        .map((w) => ({ path: w.path, name: w.branch && w.branch !== "HEAD" ? w.branch : basename(w.path), main: false })),
    ],
    [data, project.path, project.name]
  );
  const hits = useMemo(() => fuzzySearch(query, checkouts, { keys: KEYS }), [query, checkouts]);

  if (hits.length === 0) return <CrumbEmpty>No matching worktrees</CrumbEmpty>;
  return hits.map(({ item, indexes }) => {
    const Icon = item.main ? FolderGit2 : GitBranch;
    return (
      <CrumbItem
        key={item.path}
        id={item.path}
        name={item.name}
        indexes={indexes[0]}
        icon={<Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />}
        current={item.path === currentPath}
        onPick={() => {
          onPicked();
          void (item.main ? goToProject(project.id) : goToWorktree(project.id, item.path));
        }}
      />
    );
  });
}
