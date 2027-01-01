import { useState } from "react";
import { Button } from "@/components/ui/button";
import { SettingsGroup } from "@/features/settings/ui/SettingsGroup";
import { machineOfPath } from "@/lib/machineNames";
import { useMachines } from "@/lib/machines";
import { removeMany, removeOne } from "./removeWorktrees";
import { refreshWorktreeReview } from "./useWorktreeReview";
import { byProject, countWorktrees, mergedAndFree, type ReviewedWorktree } from "./worktreeReview";
import { WorktreeRow } from "./WorktreeRow";

const NOTHING: ReadonlySet<string> = new Set();

/** Every worktree by project, to tick and remove. */
export function WorktreeList({
  worktrees,
  picked,
  onPick,
}: {
  worktrees: readonly ReviewedWorktree[];
  picked: ReadonlySet<string>;
  onPick: (paths: ReadonlySet<string>) => void;
}) {
  const machines = useMachines();
  const [removing, setRemoving] = useState(NOTHING);
  const chosen = worktrees.filter((wt) => picked.has(wt.path));
  const merged = mergedAndFree(worktrees);
  const busy = removing.size > 0;

  const toggle = (path: string, on: boolean) => {
    const next = new Set(picked);
    if (on) next.add(path);
    else next.delete(path);
    onPick(next);
  };
  const during = async (list: readonly ReviewedWorktree[], remove: (onStart: () => void) => Promise<unknown>) => {
    try {
      await remove(() => setRemoving(new Set(list.map((wt) => wt.path))));
      await refreshWorktreeReview();
    } finally {
      setRemoving(NOTHING);
    }
  };

  return (
    <>
      <div className="sticky top-0 z-10 -my-2 flex items-center gap-2 bg-panel px-1 py-2">
        <span className="mr-auto text-xs tabular-nums text-muted-foreground">
          {chosen.length ? `${chosen.length} of ${countWorktrees(worktrees.length)} selected` : countWorktrees(worktrees.length)}
        </span>
        {chosen.length ? (
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => onPick(NOTHING)}>
            Clear
          </Button>
        ) : null}
        {merged.length ? (
          <Button size="sm" variant="outline" disabled={busy} onClick={() => onPick(new Set([...picked, ...merged]))}>
            Select all merged
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="destructive"
          disabled={busy || !chosen.length}
          onClick={() => void during(chosen, (onStart) => removeMany(chosen, onStart))}
        >
          {busy ? "Removing…" : chosen.length ? `Remove ${countWorktrees(chosen.length)}` : "Remove"}
        </Button>
      </div>
      {byProject(worktrees).map((project) => {
        const machine = machines.find((m) => m.id === machineOfPath(project.path));
        return (
          <SettingsGroup key={project.id} title={machine ? `${project.name} on ${machine.name}` : project.name}>
            {project.worktrees.map((wt) => (
              <WorktreeRow
                key={wt.path}
                worktree={wt}
                picked={picked.has(wt.path)}
                removing={removing.has(wt.path)}
                disabled={busy}
                onPick={(on) => toggle(wt.path, on)}
                onRemove={() => void during([wt], (onStart) => removeOne(wt, onStart))}
              />
            ))}
          </SettingsGroup>
        );
      })}
    </>
  );
}
