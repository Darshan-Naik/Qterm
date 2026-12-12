import { ChevronLeft, FolderTree, Loader2, Plus, Trash2 } from "lucide-react";
import { confirm } from "@/lib/confirm";
import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { GitWorktree } from "./types";

export function GitWorktreeList({
  worktrees,
  busy,
  error,
  onBack,
  onCreate,
  onRemove,
  onPrune,
}: {
  worktrees: GitWorktree[];
  busy: string | null;
  error?: string;
  onBack: () => void;
  onCreate?: () => void;
  onRemove: (path: string) => void;
  onPrune: () => void;
}) {
  const extras = worktrees.filter((w) => !w.main);

  const remove = async (wt: GitWorktree) => {
    const ok = await confirm({
      title: "Remove worktree?",
      description: `${wt.branch} at ${wt.path} will be deleted from disk.`,
      confirmLabel: "Remove",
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
        <WithTooltip label="Back (Esc)">
          <button
            type="button"
            aria-label="Back"
            className="flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
            onClick={onBack}
          >
            <ChevronLeft className="size-3.5" />
          </button>
        </WithTooltip>
        <span className="min-w-0 flex-1 text-[13px] font-medium">Worktrees</span>
        {onCreate ? (
          <button
            type="button"
            disabled={!!busy}
            className="flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50"
            onClick={onCreate}
          >
            <Plus className="size-3" />
            New
          </button>
        ) : null}
        <button
          type="button"
          disabled={!!busy}
          className="cursor-pointer rounded-md px-2 py-1 text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50"
          onClick={onPrune}
        >
          {busy === "prune" ? <Loader2 className="inline size-3 animate-spin" /> : "Prune"}
        </button>
      </div>
      {error ? (
        <p className="border-b border-border/70 px-3 py-1.5 text-[11px] text-destructive">{error}</p>
      ) : null}
      <div className="min-h-0 flex-1 overflow-auto p-1.5">
        {extras.length === 0 ? (
          <p className="px-2 py-8 text-center text-[12px] text-muted-foreground">No extra worktrees.</p>
        ) : (
          extras.map((w) => {
            const spinning = busy === `worktree-remove:${w.path}`;
            return (
              <div
                key={w.path}
                className="group/wt flex min-w-0 items-center gap-2 rounded-md px-2 py-1.5 hover:bg-accent/60"
              >
                <FolderTree className="size-3.5 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12px] text-foreground" title={w.path}>
                    {w.branch || "HEAD"}
                  </div>
                </div>
                {spinning ? (
                  <Loader2 className="size-3.5 shrink-0 animate-spin text-muted-foreground" />
                ) : (
                  <WithTooltip label="Remove worktree">
                    <button
                      type="button"
                      disabled={!!busy}
                      aria-label="Remove worktree"
                      className={cn(
                        "flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground",
                        "opacity-0 hover:bg-accent hover:text-destructive group-hover/wt:opacity-100 group-focus-within/wt:opacity-100",
                        "disabled:opacity-0"
                      )}
                      onClick={() => void remove(w)}
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </WithTooltip>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
