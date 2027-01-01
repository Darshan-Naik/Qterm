import type { ReactNode } from "react";
import { ROW_HEIGHT } from "./rowLook";

const CHUNK = 50;

/** A long run of rows in pieces the browser skips while they are out of sight. */
export function DiffChunks({ count, children }: { count: number; children: (index: number) => ReactNode }) {
  const chunks: ReactNode[] = [];
  for (let from = 0; from < count; from += CHUNK) {
    const to = Math.min(count, from + CHUNK);
    const rows: ReactNode[] = [];
    for (let i = from; i < to; i++) rows.push(children(i));
    chunks.push(
      <div
        key={from}
        className="[content-visibility:auto]"
        style={{ containIntrinsicSize: `auto ${Math.round((to - from) * ROW_HEIGHT)}px` }}
      >
        {rows}
      </div>
    );
  }
  return chunks;
}
