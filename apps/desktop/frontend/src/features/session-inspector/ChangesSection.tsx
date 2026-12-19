import type { PullRequestSummary } from "@/features/pull-request";
import { BranchPRMeta } from "./BranchPRMeta";
import { PullRequestRow } from "./PullRequestRow";
import type { BranchPRStats } from "./useSessionChanges";

type Props = {
  isRepo: boolean;
  canOpenGit: boolean;
  dirty: boolean;
  branch?: string;
  ahead?: number;
  behind?: number;
  branchPR: PullRequestSummary | null;
  branchRaised: boolean;
  otherPRs: PullRequestSummary[];
  stats: BranchPRStats | null;
  uncommitted: number;
  onOpenPR: (number: number) => void;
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
  branchPR,
  branchRaised,
  otherPRs,
  stats,
  uncommitted,
  onOpenPR,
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
  const files = dirty
    ? uncommitted > 0
      ? `${uncommitted} uncommitted file${uncommitted === 1 ? "" : "s"}`
      : "Uncommitted changes"
    : null;

  return (
    <div className="space-y-2">
      {branchPR || otherPRs.length ? (
        <div className="flex flex-col gap-0.5">
          {branchPR ? (
            <PullRequestRow
              pr={branchPR}
              onOpen={() => onOpenPR(branchPR.number)}
              meta={<BranchPRMeta pr={branchPR} raised={branchRaised} stats={stats} />}
            />
          ) : null}
          {otherPRs.map((pr) => (
            <PullRequestRow key={pr.number} pr={pr} onOpen={() => onOpenPR(pr.number)} />
          ))}
        </div>
      ) : null}
      {bits.length || !dirty ? (
        <p className="text-[12px] text-muted-foreground">
          {bits.length ? bits.join(" · ") : "Working tree is clean."}
        </p>
      ) : null}
      {files ? (
        <div className="flex items-center gap-2 text-[12px]">
          <span className="min-w-0 flex-1 truncate text-sidebar-foreground">{files}</span>
          {canOpenGit ? (
            <button
              type="button"
              className="shrink-0 text-muted-foreground underline-offset-2 hover:text-sidebar-foreground hover:underline"
              onClick={onOpenReview}
            >
              Review
            </button>
          ) : null}
        </div>
      ) : null}
      {canOpenGit ? (
        <div className="flex flex-wrap gap-3">
          {files ? null : (
            <button
              type="button"
              className="text-[12px] text-sidebar-foreground underline-offset-2 hover:underline"
              onClick={onOpenReview}
            >
              Review changes
            </button>
          )}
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
