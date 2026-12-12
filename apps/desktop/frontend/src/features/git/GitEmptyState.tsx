import { Check, CircleAlert, Loader2 } from "lucide-react";

export function GitEmptyState({
  loading,
  ahead,
  behind,
  isRepo = true,
  error,
}: {
  loading: boolean;
  ahead: number;
  behind: number;
  isRepo?: boolean;
  error?: string;
}) {
  // A failed status or a folder outside git must not read as "No local changes".
  if (!loading && (!isRepo || error)) {
    return (
      <div className="flex min-h-[9.5rem] flex-1 flex-col items-center justify-center gap-1 px-4 py-6 text-center">
        <CircleAlert className="mb-1 size-4 text-muted-foreground/80" />
        <p className="text-[13px] text-foreground">{isRepo ? "Git status failed" : "Not a git repository"}</p>
        {isRepo && error ? <p className="line-clamp-3 text-[12px] text-muted-foreground">{error}</p> : null}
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
          : "Up to date";

  return (
    <div className="flex min-h-[9.5rem] flex-1 flex-col items-center justify-center gap-1 px-4 py-6 text-center">
      {loading ? (
        <Loader2 className="size-4 animate-spin text-muted-foreground" />
      ) : (
        <>
          <Check className="mb-1 size-4 text-muted-foreground/80" />
          <p className="text-[13px] text-foreground">No local changes</p>
          <p className="text-[12px] text-muted-foreground">{sync}</p>
        </>
      )}
    </div>
  );
}
