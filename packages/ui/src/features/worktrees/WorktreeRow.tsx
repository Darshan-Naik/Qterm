import { useId } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { RelativeTime } from "@/components/ui/relative-time";
import { pathOnMachine } from "@/lib/machineNames";
import { formatDateTime } from "@/lib/formatTime";
import { worktreeLabel, type ReviewedWorktree } from "./worktreeReview";
import { WorktreeStateBadge } from "./WorktreeStateBadge";

/** One worktree: to tick, or to remove right here. */
export function WorktreeRow({
  worktree: wt,
  picked,
  removing,
  disabled,
  onPick,
  onRemove,
}: {
  worktree: ReviewedWorktree;
  picked: boolean;
  removing: boolean;
  disabled: boolean;
  onPick: (on: boolean) => void;
  onRemove: () => void;
}) {
  const id = useId();
  const label = worktreeLabel(wt);
  return (
    <div className="flex items-center gap-3 px-5 py-2.5" data-worktree={wt.path}>
      <input
        id={id}
        type="checkbox"
        checked={picked}
        disabled={disabled}
        onChange={(e) => onPick(e.target.checked)}
        className="shrink-0 accent-primary"
      />
      <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-medium" title={pathOnMachine(wt.path)}>
            {label}
          </span>
          <WorktreeStateBadge state={wt.state} />
          {wt.branch ? null : <span className="shrink-0 text-meta text-muted-foreground">No branch</span>}
        </span>
        {wt.keeps?.length ? (
          <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{wt.keeps.join(" · ")}</span>
        ) : null}
      </label>
      {wt.lastActive ? (
        <RelativeTime
          at={wt.lastActive}
          title={`Last used ${formatDateTime(wt.lastActive)}`}
          className="shrink-0 text-meta tabular-nums text-muted-foreground"
        />
      ) : null}
      {removing ? (
        <span role="status" aria-label={`Removing ${label}`} className="flex size-7 shrink-0 items-center justify-center">
          <Loader2 className="size-3.5 animate-spin text-muted-foreground" />
        </span>
      ) : (
        <IconButton size="md" tone="danger" label="Remove worktree" disabled={disabled} onClick={onRemove}>
          <Trash2 />
        </IconButton>
      )}
    </div>
  );
}
