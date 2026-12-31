import { Check, CircleAlert, CloudUpload, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DelayedLoading } from "@/components/ui/delayed-loading";

export function GitEmptyState({
  loading,
  ahead,
  behind,
  canPublish = false,
  syncing = false,
  isRepo = true,
  error,
  onSync,
  onReview,
}: {
  loading: boolean;
  ahead: number;
  behind: number;
  /** The branch isn't on the remote yet. */
  canPublish?: boolean;
  syncing?: boolean;
  isRepo?: boolean;
  error?: string;
  /** Pulls what is behind and pushes what is ahead, or publishes the branch. */
  onSync?: () => void;
  /** Opens the branch review; shown when the branch is ahead. */
  onReview?: () => void;
}) {
  // A failed status or a folder outside git must not read as "No local changes".
  if (!loading && (!isRepo || error)) {
    return (
      <div className="flex min-h-[9.5rem] flex-1 flex-col items-center justify-center gap-1 px-4 py-6 text-center">
        <CircleAlert className="mb-1 size-4 text-muted-foreground/80" />
        <p className="text-sm text-foreground">{isRepo ? "Git status failed" : "Not a git repository"}</p>
        {isRepo && error ? <p className="line-clamp-3 text-xs text-muted-foreground">{error}</p> : null}
      </div>
    );
  }
  const sync =
    ahead > 0 && behind > 0
      ? `${behind} to pull · ${ahead} to push`
      : ahead > 0
        ? `${ahead} to push`
        : behind > 0
          ? `${behind} to pull`
          : canPublish
            ? "Not published yet"
            : "Up to date";

  return (
    <div className="flex min-h-[9.5rem] flex-1 flex-col items-center justify-center gap-1 px-4 py-6 text-center">
      {loading ? (
        <DelayedLoading label="Checking status…" />
      ) : (
        <>
          <Check className="mb-1 size-4 text-muted-foreground/80" />
          <p className="text-sm text-foreground">No local changes</p>
          <p className="text-xs text-muted-foreground">{sync}</p>
          {onSync && (canPublish || ahead > 0 || behind > 0) ? (
            <Button type="button" size="sm" className="mt-2" disabled={syncing} onClick={onSync}>
              {syncing ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : canPublish ? (
                <CloudUpload className="size-3.5" />
              ) : (
                <RefreshCw className="size-3.5" />
              )}
              {canPublish ? "Publish branch" : "Sync changes"}
            </Button>
          ) : null}
          {onReview && ahead > 0 ? (
            <button
              type="button"
              className="mt-1 cursor-pointer text-meta text-muted-foreground hover:text-foreground"
              onClick={onReview}
            >
              Review branch
            </button>
          ) : null}
        </>
      )}
    </div>
  );
}
