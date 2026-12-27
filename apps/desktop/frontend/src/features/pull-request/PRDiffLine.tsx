import type { ReactNode } from "react";
import { Plus } from "lucide-react";
import { DiffRow, type DiffLine } from "@/features/diff";

/** One diff row, its comment button, and whatever sits under it (conversations, a comment being written). */
export function PRDiffLine({
  line,
  html,
  commentOn,
  onComment,
  children,
}: {
  line: DiffLine;
  html?: string;
  /** The line number a comment here goes on; null when it can't take one. */
  commentOn: number | null;
  onComment: () => void;
  children?: ReactNode;
}) {
  return (
    <>
      <div className="group/diffline relative">
        {commentOn !== null ? (
          <button
            type="button"
            aria-label={`Comment on line ${commentOn}`}
            title="Comment on this line"
            onClick={onComment}
            className="pointer-events-none absolute left-0.5 top-0.5 z-[1] flex size-4 cursor-pointer items-center justify-center rounded bg-primary text-primary-foreground opacity-0 transition-opacity group-hover/diffline:pointer-events-auto group-hover/diffline:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100"
          >
            <Plus className="size-3" />
          </button>
        ) : null}
        <DiffRow line={line} html={html} />
      </div>
      {children ? <div className="border-y border-border/40 bg-muted/30">{children}</div> : null}
    </>
  );
}
