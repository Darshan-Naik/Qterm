import { GitMerge, GitPullRequest, GitPullRequestClosed, GitPullRequestDraft } from "lucide-react";
import { cn } from "@/lib/utils";
import { STATE_TONE, type PRState } from "./types";

const ICON = {
  open: GitPullRequest,
  draft: GitPullRequestDraft,
  merged: GitMerge,
  closed: GitPullRequestClosed,
};

/** The same icon and colour for a PR state everywhere it shows. */
export function PRStateIcon({ state, className }: { state: PRState; className?: string }) {
  const Icon = ICON[state] ?? GitPullRequest;
  return <Icon className={cn("shrink-0", STATE_TONE[state] ?? "text-muted-foreground", className)} />;
}
