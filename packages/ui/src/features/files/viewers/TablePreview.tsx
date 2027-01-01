import { useEffect, useMemo, useRef } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Table2 } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/lib/utils";
import type { TableCell } from "./tableFind";

const ROW_HEIGHT = 26;
const INDEX_WIDTH = 48;
const CELL_WIDTH = 176;
/** Kept beside a match brought in from the side. */
const MARGIN = 16;
const CELL_CLASS = "flex w-44 shrink-0 items-center border-r border-border/40 px-2";
const INDEX_CLASS =
  "sticky left-0 flex w-12 shrink-0 items-center justify-end border-r border-border/40 bg-panel px-2 font-mono text-micro tabular-nums text-muted-foreground";

const keyOf = (cell: TableCell) => `${cell.row}:${cell.col}`;

/** A CSV or TSV file as a table, its first row the header: only the rows on screen are drawn, so large files scroll smoothly. */
export function TablePreview({
  rows,
  columnCount,
  matches,
  current,
}: {
  rows: readonly (readonly string[])[];
  columnCount: number;
  matches: readonly TableCell[];
  /** The match being looked at. */
  current: TableCell | null;
}) {
  const columns = useMemo(() => Array.from({ length: columnCount }, (_, i) => i), [columnCount]);
  const found = useMemo(() => new Set(matches.map(keyOf)), [matches]);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const bodyCount = Math.max(rows.length - 1, 0);
  const virtualizer = useVirtualizer({
    count: bodyCount,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 20,
  });

  useEffect(() => {
    const el = scrollRef.current;
    if (!current || !el) return;
    if (current.row > 0) virtualizer.scrollToIndex(current.row - 1, { align: "center" });
    else el.scrollTop = 0;
    const left = INDEX_WIDTH + current.col * CELL_WIDTH;
    if (left < el.scrollLeft + INDEX_WIDTH) el.scrollLeft = Math.max(0, left - INDEX_WIDTH - MARGIN);
    else if (left + CELL_WIDTH > el.scrollLeft + el.clientWidth) el.scrollLeft = left + CELL_WIDTH - el.clientWidth + MARGIN;
  }, [current, virtualizer]);

  if (rows.length === 0) return <EmptyState icon={Table2} title="This table has no rows" />;

  const cells = (row: number) =>
    columns.map((col) => {
      const text = rows[row][col];
      const isCurrent = current?.row === row && current.col === col;
      return (
        <div
          key={col}
          className={cn(
            CELL_CLASS,
            isCurrent ? "bg-primary text-primary-foreground" : found.has(`${row}:${col}`) && "bg-primary/20",
          )}
        >
          <span className="truncate" data-truncate-title={text}>
            {text}
          </span>
        </div>
      );
    });

  return (
    <div ref={scrollRef} className="h-full w-full select-text overflow-auto text-xs">
      <div className="w-max min-w-full">
        <div
          className="sticky top-0 z-10 flex border-b border-border/60 bg-sidebar font-medium"
          style={{ height: ROW_HEIGHT }}
        >
          <div className={cn(INDEX_CLASS, "z-10 bg-sidebar")} />
          {cells(0)}
        </div>
        <div className="relative" style={{ height: virtualizer.getTotalSize() }}>
          {virtualizer.getVirtualItems().map((item) => (
            <div
              key={item.key}
              className="absolute left-0 flex border-b border-border/40 hover:bg-hover"
              style={{ top: item.start, height: ROW_HEIGHT }}
            >
              <div className={INDEX_CLASS}>{item.index + 1}</div>
              {cells(item.index + 1)}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
