import { useCallback, useEffect } from "react";
import { invalidateQuery } from "qortex-query-react";
import { useGitSnapshot } from "@/queries";
import {
  onPullRequestsChanged,
  usePullRequestDetail,
  useSessionPullRequests,
  type PullRequestSummary,
} from "@/features/pull-request";

const POLL_MS = 60_000;

export type BranchPRStats = {
  additions: number;
  deletions: number;
  comments: number;
  failing: number;
  running: number;
};

export type SessionChanges = {
  branch: PullRequestSummary | null;
  branchRaised: boolean;
  others: PullRequestSummary[];
  stats: BranchPRStats | null;
  uncommitted: number;
  summary: string | undefined;
  /** Asks for the pull requests again. */
  refresh: () => void;
};

/**
 * The Changes section's data: the session's pull requests (the branch's and
 * the others it opened) and how many files are uncommitted. The branch PR's
 * detail and the file list are read only while the section is open.
 */
export function useSessionChanges(opts: {
  sessionId: string;
  path: string;
  enabled: boolean;
  open: boolean;
  isRepo: boolean;
  dirty: boolean;
}): SessionChanges {
  const { sessionId, path, enabled, open, isRepo, dirty } = opts;
  const prs = useSessionPullRequests(sessionId, enabled && isRepo);
  const branch = prs.data?.branch ?? null;
  const others = prs.data?.others ?? [];
  const detailQuery = usePullRequestDetail(path, branch?.number ?? null, open && !!branch);
  const snapshot = useGitSnapshot(path, open && dirty);

  const refresh = useCallback(() => {
    if (sessionId) invalidateQuery(["pr-session-all", sessionId]);
  }, [sessionId]);

  useEffect(() => {
    if (!enabled || !sessionId) return;
    const tick = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const timer = window.setInterval(tick, POLL_MS);
    const off = onPullRequestsChanged(refresh);
    return () => {
      window.clearInterval(timer);
      off();
    };
  }, [enabled, sessionId, refresh]);

  const detail = detailQuery.data && detailQuery.data.number === branch?.number ? detailQuery.data : null;
  const stats: BranchPRStats | null = detail
    ? {
        additions: detail.additions,
        deletions: detail.deletions,
        comments: (detail.comments?.length ?? 0) + (detail.threads?.length ?? 0),
        failing: detail.checkList?.filter((c) => c.status === "failing").length ?? 0,
        running: detail.checkList?.filter((c) => c.status === "pending").length ?? 0,
      }
    : null;
  const uncommitted = dirty ? ((snapshot.data as { files?: unknown[] } | undefined)?.files?.length ?? 0) : 0;

  const all = branch ? [branch, ...others] : others;
  const failing = all.filter((p) => p.checks === "failing").length;
  let summary: string | undefined;
  if (all.length > 0) {
    summary = `${all.length} pull request${all.length === 1 ? "" : "s"}${failing ? ` · ${failing} failing` : ""}`;
  } else if (uncommitted > 0) {
    summary = `${uncommitted} uncommitted`;
  } else if (isRepo) {
    summary = dirty ? "uncommitted" : "clean";
  }

  return { branch, branchRaised: !!prs.data?.branchRaised, others, stats, uncommitted, summary, refresh };
}
