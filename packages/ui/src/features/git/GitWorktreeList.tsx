import { ChevronLeft, FolderTree, Loader2, Lock, MessageSquarePlus, Plus, Trash2 } from "lucide-react";
import { confirm } from "@/lib/confirm";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { IconButton } from "@/components/ui/icon-button";
import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { GitWorktree } from "./types";

const ROW_ACTION = "opacity-0 group-hover/wt:opacity-100 group-focus-within/wt:opacity-100 pointer-coarse:opacity-100";

/** Inside the repo, from its folder; elsewhere, the whole path. */
function shortPath(path: string, root?: string): string {
  return root && path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path;
}

export function GitWorktreeList({
  worktrees,
  busy,
  error,
  onBack,
  onCreate,
  onNewSession,
  onRemove,
  onPrune,
}: {
  worktrees: GitWorktree[];
  busy: string | null;
  error?: string;
  onBack: () => void;
  onCreate?: () => void;
  onNewSession?: (path: string) => void;
  onRemove: (path: string) => void;
  onPrune: () => void;
}) {
  const extras = worktrees.filter((w) => !w.main);
  const root = worktrees.find((w) => w.main)?.path;

  const remove = async (wt: GitWorktree) => {
    const ok = await confirm({
      title: `Remove worktree “${wt.branch}”?`,
      description: "Its folder is deleted. The branch is kept.",
      confirmLabel: "Remove worktree",
      destructive: true,
    });
    if (ok) onRemove(wt.path);
  };

  return (
    <div
      className="flex h-full min-h-0 flex-1 flex-col bg-sidebar"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onBack();
        }
      }}
    >
      <div className="flex items-center gap-1 border-b border-border/70 px-1.5 py-1.5">
        <IconButton size="md" label="Back (Esc)" onClick={onBack}>
          <ChevronLeft />
        </IconButton>
        <span className="min-w-0 flex-1 text-sm font-medium">Worktrees</span>
        {onCreate ? (
          <Button size="sm" variant="ghost" disabled={!!busy} onClick={onCreate}>
            <Plus />
            New
          </Button>
        ) : null}
        <Button size="sm" variant="ghost" title="Forget worktrees whose folder is gone" disabled={!!busy} onClick={onPrune}>
          {busy === "prune" ? <Loader2 className="animate-spin" /> : null}
          Prune
        </Button>
      </div>
      {error ? (
        <p className="border-b border-border/70 px-3 py-1.5 text-meta text-destructive">{error}</p>
      ) : null}
      <div className="min-h-0 flex-1 overflow-auto p-1.5">
        {extras.length === 0 ? (
          <EmptyState
            look="compact"
            icon={FolderTree}
            title="No worktrees"
            actions={onCreate ? [{ id: "new", label: "New worktree", onClick: onCreate, primary: true }] : []}
          />
        ) : (
          extras.map((w) => {
            const spinning = busy === `worktree-remove:${w.path}`;
            return (
              <div
                key={w.path}
                className="group/wt flex min-w-0 items-center gap-2 rounded-md px-2 py-1.5 hover:bg-hover"
              >
                <FolderTree className="size-3.5 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs text-foreground" title={w.path}>
                    {w.branch === "HEAD" ? "Detached" : w.branch}
                  </div>
                  <div className="truncate text-meta text-muted-foreground" title={w.path}>
                    {w.prunable ? "Folder is gone. Prune to forget it." : shortPath(w.path, root)}
                  </div>
                </div>
                {w.locked ? (
                  <WithTooltip label="Locked">
                    <Lock aria-label="Locked" className="size-3 shrink-0 text-muted-foreground" />
                  </WithTooltip>
                ) : null}
                {onNewSession && !w.prunable && !spinning ? (
                  <IconButton label="New session here" className={ROW_ACTION} onClick={() => onNewSession(w.path)}>
                    <MessageSquarePlus />
                  </IconButton>
                ) : null}
                {spinning ? (
                  <Loader2 className="size-3.5 shrink-0 animate-spin text-muted-foreground" />
                ) : w.prunable ? null : (
                  <IconButton
                    label="Remove worktree"
                    tone="danger"
                    disabled={!!busy}
                    className={cn(ROW_ACTION, "disabled:opacity-0")}
                    onClick={() => void remove(w)}
                  >
                    <Trash2 />
                  </IconButton>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
