/** Shapes returned by the Go PR service (internal/pullrequest). */

export type PRState = "open" | "draft" | "merged" | "closed";
export type PRChecks = "passing" | "failing" | "pending" | "none";
export type PRCheckStatus = "passing" | "failing" | "pending" | "skipped";
export type PRMergeMethod = "squash" | "merge" | "rebase";

export type PullRequestSummary = {
  number: number;
  title: string;
  url: string;
  state: PRState;
  checks: PRChecks;
  headRefName: string;
  baseRefName: string;
};

export type PullRequestListItem = PullRequestSummary & {
  author: string;
  updatedAt: string;
};

export type PullRequestLookup = {
  available: boolean;
  pr: PullRequestSummary | null;
  reason?: string;
};

/** A session's Changes section: the branch's PR and the others it opened. */
export type SessionPullRequests = {
  available: boolean;
  branch: PullRequestSummary | null;
  branchRaised: boolean;
  others: PullRequestSummary[] | null;
  reason?: string;
};

export type PullRequestList = {
  available: boolean;
  prs: PullRequestListItem[];
  more: boolean;
  reason?: string;
};

export type PullRequestCheck = {
  name: string;
  status: PRCheckStatus;
  url: string;
  runId?: string;
  jobId?: string;
};

export type PullRequestReaction = {
  content: string;
  count: number;
  viewerReacted: boolean;
};

export type PullRequestComment = {
  id: string;
  kind: "issue" | "review-comment";
  author: string;
  body: string;
  createdAt: string;
  url: string;
  canEdit: boolean;
  canDelete: boolean;
  canReact: boolean;
  reactions: PullRequestReaction[];
};

export type PullRequestReview = {
  id: string;
  author: string;
  state: string;
  body: string;
  submittedAt: string;
};

export type PullRequestFile = {
  path: string;
  additions: number;
  deletions: number;
};

export type PullRequestThread = {
  id: string;
  path: string;
  line: number;
  side: "left" | "right";
  resolved: boolean;
  outdated: boolean;
  canResolve: boolean;
  canReply: boolean;
  diffHunk: string;
  comments: PullRequestComment[];
};

export type PullRequestDetail = PullRequestSummary & {
  body: string;
  author: string;
  createdAt: string;
  updatedAt: string;
  additions: number;
  deletions: number;
  reviewDecision: "" | "approved" | "changes-requested" | "review-required";
  reviewers: string[];
  labels: string[];
  checkList: PullRequestCheck[];
  comments: PullRequestComment[];
  reviews: PullRequestReview[];
  threads: PullRequestThread[];
  files: PullRequestFile[];
  headOid: string;
  baseOid: string;
  mergeBlockReason: string;
  mergeMethods: PRMergeMethod[];
  defaultMergeMethod: PRMergeMethod | "";
  viewerIsAuthor: boolean;
  viewerLogin: string;
  canMerge: boolean;
  behindBase: boolean;
  canUpdateBranch: boolean;
  autoMergeAllowed: boolean;
  autoMergeMethod: PRMergeMethod | "";
  deleteBranchDefault: boolean;
  crossRepository: boolean;
};

export type ActionResult = { ok: boolean; error?: string; url?: string; note?: string };

/**
 * How a panel section performs a write: the panel owns busy state, toasts and
 * the refresh. Resolves true when GitHub accepted it. A null message skips
 * the success toast (the result is plain to see).
 */
export type PRAct = (success: string | null, run: () => Promise<ActionResult>) => Promise<boolean>;

export const STATE_LABEL: Record<PRState, string> = {
  open: "Open",
  draft: "Draft",
  merged: "Merged",
  closed: "Closed",
};

export const STATE_TONE: Record<PRState, string> = {
  open: "text-status-success",
  draft: "text-muted-foreground",
  merged: "text-status-running",
  closed: "text-status-error",
};

export const CHECKS_LABEL: Record<PRChecks, string> = {
  passing: "Checks passing",
  failing: "Checks failing",
  pending: "Checks running",
  none: "No checks",
};

export const CHECK_DOT: Record<PRChecks, string> = {
  passing: "bg-status-success",
  failing: "bg-status-error",
  pending: "bg-status-waiting",
  none: "bg-transparent",
};

/** A query's error as one line. */
export function errorText(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === "object" && "message" in err) return String((err as { message: unknown }).message);
  return err ? String(err) : "";
}
