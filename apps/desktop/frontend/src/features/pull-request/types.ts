export type PullRequestSummary = {
  number: number;
  title: string;
  url: string;
  state: string;
  checks: string;
  headRefName: string;
  baseRefName: string;
};

export type PullRequestListItem = PullRequestSummary & {
  author: string;
  updatedAt: string;
};

export type PullRequestCheck = {
  name: string;
  status: string;
  url: string;
};

export type PullRequestComment = {
  id: string;
  author: string;
  body: string;
  createdAt: string;
  url: string;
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

export type PullRequestDetail = PullRequestSummary & {
  body: string;
  author: string;
  createdAt: string;
  updatedAt: string;
  additions: number;
  deletions: number;
  reviewDecision: string;
  reviewers: string[];
  labels: string[];
  checkList: PullRequestCheck[];
  comments: PullRequestComment[];
  reviews: PullRequestReview[];
  files: PullRequestFile[];
  mergeBlockReason: string;
  viewerIsAuthor: boolean;
};

export function asSummary(raw: unknown): PullRequestSummary | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Record<string, unknown>;
  const number = Number(s.number) || 0;
  if (!number) return null;
  return {
    number,
    title: String(s.title || ""),
    url: String(s.url || ""),
    state: String(s.state || "open"),
    checks: String(s.checks || "none"),
    headRefName: String(s.headRefName || ""),
    baseRefName: String(s.baseRefName || ""),
  };
}

export function asDetail(raw: unknown): PullRequestDetail | null {
  const base = asSummary(raw);
  if (!base) return null;
  const s = raw as Record<string, unknown>;
  return {
    ...base,
    body: String(s.body || ""),
    author: String(s.author || ""),
    createdAt: String(s.createdAt || ""),
    updatedAt: String(s.updatedAt || ""),
    additions: Number(s.additions) || 0,
    deletions: Number(s.deletions) || 0,
    reviewDecision: String(s.reviewDecision || ""),
    reviewers: Array.isArray(s.reviewers) ? s.reviewers.map(String) : [],
    labels: Array.isArray(s.labels) ? s.labels.map(String) : [],
    checkList: Array.isArray(s.checkList)
      ? s.checkList.map((c) => {
          const x = (c || {}) as Record<string, unknown>;
          return {
            name: String(x.name || ""),
            status: String(x.status || "pending"),
            url: String(x.url || ""),
          };
        })
      : [],
    comments: Array.isArray(s.comments)
      ? s.comments.map((c) => {
          const x = (c || {}) as Record<string, unknown>;
          return {
            id: String(x.id || ""),
            author: String(x.author || ""),
            body: String(x.body || ""),
            createdAt: String(x.createdAt || ""),
            url: String(x.url || ""),
          };
        })
      : [],
    reviews: Array.isArray(s.reviews)
      ? s.reviews.map((r) => {
          const x = (r || {}) as Record<string, unknown>;
          return {
            id: String(x.id || ""),
            author: String(x.author || ""),
            state: String(x.state || ""),
            body: String(x.body || ""),
            submittedAt: String(x.submittedAt || ""),
          };
        })
      : [],
    files: Array.isArray(s.files)
      ? s.files.map((f) => {
          const x = (f || {}) as Record<string, unknown>;
          return {
            path: String(x.path || ""),
            additions: Number(x.additions) || 0,
            deletions: Number(x.deletions) || 0,
          };
        })
      : [],
    mergeBlockReason: String(s.mergeBlockReason || ""),
    viewerIsAuthor: !!s.viewerIsAuthor,
  };
}

export const STATE_LABEL: Record<string, string> = {
  open: "Open",
  draft: "Draft",
  merged: "Merged",
  closed: "Closed",
};

export function stateTone(state: string): string {
  switch (state) {
    case "open":
      return "text-emerald-500";
    case "draft":
      return "text-muted-foreground";
    case "merged":
      return "text-violet-500";
    case "closed":
      return "text-destructive";
    default:
      return "text-muted-foreground";
  }
}

export function checksTone(checks: string): string {
  switch (checks) {
    case "passing":
      return "text-emerald-500";
    case "failing":
      return "text-destructive";
    case "pending":
      return "text-amber-500";
    default:
      return "text-muted-foreground";
  }
}
