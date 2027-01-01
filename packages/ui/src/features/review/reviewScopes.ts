import type { ReviewScopeKind } from "./openReview";

export const REVIEW_SCOPES: readonly { value: ReviewScopeKind; label: string }[] = [
  { value: "uncommitted", label: "Uncommitted" },
  { value: "all", label: "Branch" },
  { value: "commit", label: "Commit" },
];

/** What a scope with no changes says. */
export const NOTHING_IN_SCOPE: Record<ReviewScopeKind, string> = {
  uncommitted: "Nothing uncommitted",
  all: "No changes on this branch",
  commit: "This commit changes no files",
};
