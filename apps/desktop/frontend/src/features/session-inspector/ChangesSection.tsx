type Props = {
  dirty: boolean;
  branch?: string;
  ahead?: number;
  behind?: number;
  onOpenReview: () => void;
  onOpenGit: () => void;
};

export function ChangesSection({ dirty, branch, ahead, behind, onOpenReview, onOpenGit }: Props) {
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
    </div>
  );
}
