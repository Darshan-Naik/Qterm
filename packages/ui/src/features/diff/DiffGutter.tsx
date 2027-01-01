import type { MouseEvent, ReactNode } from "react";
import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The left end of a diff row, which stays put when long lines are scrolled:
 * line numbers, the sign, and a button to write about the line.
 */
export function DiffGutter({
  tone,
  noted,
  onComment,
  commentLabel,
  children,
}: {
  /** The row's own tint, painted again over the panel's colour: code passes under the gutter. */
  tone: string;
  /** Covered by a note. */
  noted?: boolean;
  onComment?: (event: MouseEvent) => void;
  commentLabel?: string;
  children?: ReactNode;
}) {
  return (
    <span className="sticky left-0 z-[1] flex shrink-0 select-none bg-background">
      <span className={cn("flex", tone)}>{children}</span>
      {noted ? <span aria-hidden className="absolute inset-y-0 left-0 w-0.5 bg-primary" /> : null}
      {onComment ? (
        <button
          type="button"
          aria-label={commentLabel}
          title={commentLabel}
          onClick={onComment}
          className="absolute left-0.5 top-0.5 flex size-4 items-center justify-center rounded bg-primary text-primary-foreground opacity-0 transition-opacity focus-ring focus-visible:opacity-100 group-hover/line:opacity-100"
        >
          <Plus className="size-3" />
        </button>
      ) : null}
    </span>
  );
}
