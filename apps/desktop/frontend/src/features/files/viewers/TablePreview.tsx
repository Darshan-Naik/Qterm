import { useMemo, useRef } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { parseDelimitedTable } from "./parseDelimited";

const ROW_HEIGHT = 26;
const CELL_CLASS = "w-44 shrink-0 truncate border-r border-border/40 px-2";
const INDEX_CLASS =
  "sticky left-0 w-12 shrink-0 border-r border-border/40 bg-panel px-2 text-right font-mono text-[10px] text-muted-foreground";

/** Virtualized CSV / TSV preview: renders only rows on screen so large files scroll smoothly. */
export function TablePreview({ source, path }: { source: string; path?: string }) {
  const delimiter = path?.toLowerCase().endsWith(".tsv") ? "\t" : undefined;
  const rows = useMemo(() => parseDelimitedTable(source, delimiter), [source, delimiter]);
  const header = rows[0] ?? [];
  const columnCount = useMemo(() => rows.reduce((max, r) => Math.max(max, r.length), 0), [rows]);
  const columns = useMemo(() => Array.from({ length: columnCount }, (_, i) => i), [columnCount]);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const bodyCount = Math.max(rows.length - 1, 0);
  const virtualizer = useVirtualizer({
    count: bodyCount,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 20,
  });

  if (rows.length === 0) {
    return (
      <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
        This file has no rows.
      </div>
    );
  }

  return (
    <div ref={scrollRef} className="h-full w-full overflow-auto text-xs">
      <div className="w-max min-w-full">
        <div
          className="sticky top-0 z-10 flex border-b border-border/60 bg-sidebar font-medium"
          style={{ height: ROW_HEIGHT, lineHeight: `${ROW_HEIGHT}px` }}
        >
          <div className={`${INDEX_CLASS} z-10 bg-sidebar`} />
          {columns.map((c) => (
            <div key={c} className={CELL_CLASS} title={header[c]}>
              {header[c]}
            </div>
          ))}
        </div>
        <div className="relative" style={{ height: virtualizer.getTotalSize() }}>
          {virtualizer.getVirtualItems().map((item) => {
            const row = rows[item.index + 1];
            if (!row) return null;
            return (
              <div
                key={item.key}
                className="absolute left-0 flex border-b border-border/30 hover:bg-accent/30"
                style={{
                  top: item.start,
                  height: ROW_HEIGHT,
                  lineHeight: `${ROW_HEIGHT}px`,
                }}
              >
                <div className={INDEX_CLASS}>{item.index + 1}</div>
                {columns.map((c) => (
                  <div key={c} className={CELL_CLASS} title={row[c]}>
                    {row[c]}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
