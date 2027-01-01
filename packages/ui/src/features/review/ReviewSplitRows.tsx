import { useMemo, type ReactNode, type Ref, type UIEvent } from "react";
import { DiffChunks } from "@/features/diff/DiffChunks";
import { DiffScroller } from "@/features/diff/DiffScroller";
import type { DiffLine } from "@/features/diff";
import { pairRows, rowsOf, segmentRows, type SplitRow } from "@/features/diff/splitRows";

export type SplitSide = "old" | "new";

const keyOf = (row: SplitRow) => rowsOf(row).join("-");

/**
 * A run of a file's rows side by side. Each side scrolls sideways as one, both
 * together; what lies under a row (a note) spans the two.
 */
export function ReviewSplitRows({
  lines,
  from,
  to,
  columns,
  wrap,
  renderCell,
  renderUnder,
  paneRef,
  onPaneScroll,
}: {
  lines: readonly DiffLine[];
  from: number;
  to: number;
  columns: number;
  wrap: boolean;
  /** `index` null: that side has no line there. */
  renderCell: (index: number | null, side: SplitSide) => ReactNode;
  /** Null when there is nothing under the row. */
  renderUnder: (index: number) => ReactNode;
  paneRef: Ref<HTMLDivElement>;
  onPaneScroll: (event: UIEvent<HTMLDivElement>) => void;
}) {
  const pairs = useMemo(() => pairRows(lines, from, to), [lines, from, to]);
  const cell = (row: SplitRow, side: SplitSide) =>
    row.kind === "hunk" ? renderCell(row.index, side) : renderCell(side === "old" ? row.left : row.right, side);

  if (wrap) {
    return (
      <DiffChunks count={pairs.length}>
        {(i) => (
          <div key={keyOf(pairs[i])}>
            <div className="flex divide-x divide-border/40 [&>*]:min-w-0 [&>*]:flex-1">
              <div className="flex">{cell(pairs[i], "old")}</div>
              <div className="flex">{cell(pairs[i], "new")}</div>
            </div>
            {rowsOf(pairs[i]).map(renderUnder)}
          </div>
        )}
      </DiffChunks>
    );
  }
  return segmentRows(pairs, (i) => renderUnder(i) !== null).map(({ rows, under }) => (
    <div key={keyOf(rows[0])}>
      <div className="flex divide-x divide-border/40">
        {(["old", "new"] as const).map((side) => (
          <DiffScroller
            key={side}
            columns={columns}
            numbers={1}
            scrollerRef={paneRef}
            onScroll={onPaneScroll}
            className="min-w-0 flex-1"
          >
            <DiffChunks count={rows.length}>{(i) => <div key={keyOf(rows[i])}>{cell(rows[i], side)}</div>}</DiffChunks>
          </DiffScroller>
        ))}
      </div>
      {under.map(renderUnder)}
    </div>
  ));
}
