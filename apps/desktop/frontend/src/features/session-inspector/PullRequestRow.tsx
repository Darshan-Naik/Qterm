import type { ReactNode } from "react";
import { PRStateIcon, type PullRequestSummary } from "@/features/pull-request";

type Props = {
  pr: PullRequestSummary;
  onOpen: () => void;
  /** A second line under the title (numbers, checks). */
  meta?: ReactNode;
};

/** One pull request in the Changes section; opens it in the PR panel. */
export function PullRequestRow({ pr, onOpen, meta }: Props) {
  return (
    <button
      type="button"
      onClick={onOpen}
      title={pr.title || undefined}
      className="-mx-1.5 flex w-[calc(100%+0.75rem)] min-w-0 items-start gap-2 rounded-md px-1.5 py-1 text-left transition-colors hover:bg-sidebar-accent/60"
    >
      <PRStateIcon state={pr.state} className="mt-0.5 size-3.5" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex min-w-0 items-baseline gap-1.5 text-[12px] text-sidebar-foreground">
          <span className="min-w-0 flex-1 truncate">{pr.title || "Pull request"}</span>
          {meta ? null : (
            <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">#{pr.number}</span>
          )}
        </span>
        {meta ? (
          <span className="flex items-center gap-1.5 text-[11px] tabular-nums text-muted-foreground">{meta}</span>
        ) : null}
      </span>
    </button>
  );
}
