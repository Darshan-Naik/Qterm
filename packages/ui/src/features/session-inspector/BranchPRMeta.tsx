import { MessageSquare } from "lucide-react";
import type { PullRequestSummary } from "@/features/pull-request";
import type { BranchPRStats } from "./useSessionChanges";

/** The branch PR's second line: number, size, comments, checks. */
export function BranchPRMeta({ pr, raised, stats }: { pr: PullRequestSummary; raised: boolean; stats: BranchPRStats | null }) {
  return (
    <>
      <span>#{pr.number}</span>
      {raised ? null : <span>· this branch</span>}
      {stats ? (
        <>
          <span className="text-status-success">+{stats.additions}</span>
          <span className="text-status-error">-{stats.deletions}</span>
          {stats.comments > 0 ? (
            <span className="inline-flex items-center gap-0.5">
              <MessageSquare className="size-3" />
              {stats.comments}
            </span>
          ) : null}
        </>
      ) : null}
      <span className="flex-1" />
      {stats && stats.failing > 0 ? (
        <span className="text-status-error">{stats.failing} failing</span>
      ) : stats && stats.running > 0 ? (
        <span className="text-status-waiting">{stats.running} running</span>
      ) : pr.checks === "failing" ? (
        <span className="text-status-error">checks failing</span>
      ) : pr.checks === "passing" ? (
        <span className="text-status-success">checks passing</span>
      ) : null}
    </>
  );
}
