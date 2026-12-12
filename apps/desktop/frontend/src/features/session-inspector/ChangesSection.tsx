type Props = {
  isRepo: boolean;
  canOpenGit: boolean;
  dirty: boolean;
  branch?: string;
  ahead?: number;
  behind?: number;
  onOpenReview: () => void;
  onOpenGit: () => void;
};

export function ChangesSection({
  isRepo,
  canOpenGit,
  dirty,
  branch,
  ahead,
  behind,
  onOpenReview,
  onOpenGit,
}: Props) {
  if (!isRepo) {
    return <p className="text-[12px] text-muted-foreground">Not a git repository.</p>;
  }

  const bits: string[] = [];
  if (branch) bits.push(branch);
  if (ahead) bits.push(`${ahead} ahead`);
  if (behind) bits.push(`${behind} behind`);
  if (dirty) bits.push("uncommitted changes");

  return (
    <div className="space-y-2">
      <p className="text-[12px] text-muted-foreground">
        {bits.length ? bits.join(" · ") : "Working tree is clean."}
      </p>
      {canOpenGit ? (
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            className="text-[12px] text-sidebar-foreground underline-offset-2 hover:underline"
            onClick={onOpenReview}
          >
            Review changes
          </button>
          <button
            type="button"
            className="text-[12px] text-sidebar-foreground underline-offset-2 hover:underline"
            onClick={onOpenGit}
          >
            Git panel
          </button>
        </div>
      ) : null}
    </div>
  );
}
