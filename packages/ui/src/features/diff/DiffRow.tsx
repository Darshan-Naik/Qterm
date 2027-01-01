import type { MouseEvent } from "react";
import { cn } from "@/lib/utils";
import { DiffCode } from "./DiffCode";
import { DiffGutter } from "./DiffGutter";
import type { DiffLine } from "./parseDiff";
import { ROW_CLASS, ROW_SIGN, ROW_TONE, SIGN_TONE } from "./rowLook";

export type DiffRowMarks = {
  /** Under a note being written. */
  selected?: boolean;
  /** Covered by a note. */
  noted?: boolean;
  onComment?: (event: MouseEvent) => void;
  commentLabel?: string;
};

const NUMBER = "w-10 shrink-0 pr-2 text-right tabular-nums text-muted-foreground/70";

/**
 * One diff row. With `side`, one half of it for a split: that version's number,
 * and an empty row where it has no line.
 */
export function DiffRow({
  line,
  html,
  wrap = false,
  side,
  selected,
  ...gutter
}: DiffRowMarks & {
  line: DiffLine | null;
  html?: string;
  /** Wraps long lines between words instead of running them past the edge. */
  wrap?: boolean;
  side?: "old" | "new";
}) {
  if (!line) {
    return (
      <div aria-hidden className={cn(ROW_CLASS, "select-none bg-muted/25")}>
        {"\u00a0"}
      </div>
    );
  }
  const tone = selected ? "bg-primary/15" : ROW_TONE[line.kind];
  return (
    <div className={cn(ROW_CLASS, tone)}>
      <DiffGutter tone={tone} {...gutter}>
        {side !== "new" ? <span className={NUMBER}>{line.oldNo ?? ""}</span> : null}
        {side !== "old" ? <span className={NUMBER}>{line.newNo ?? ""}</span> : null}
        <span className={cn("w-4 shrink-0 text-center", SIGN_TONE[line.kind])}>{ROW_SIGN[line.kind]}</span>
      </DiffGutter>
      <DiffCode text={line.text} html={html} wrap={wrap} findable={line.kind !== "hunk"} />
    </div>
  );
}
