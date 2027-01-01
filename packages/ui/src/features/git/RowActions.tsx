import type { ReactNode } from "react";

/**
 * Buttons that float in over a row as the pointer or focus is on it, left of
 * what ends the row, so neither its name nor its mark moves. The row is
 * `group/row relative`. Under a finger they are always there, in the row.
 */
export function RowActions({ children }: { children: ReactNode }) {
  return (
    <div className="pointer-events-none absolute inset-y-0 right-7 z-10 my-auto flex h-6 items-center rounded-md border border-border/60 bg-popover px-0.5 opacity-0 shadow-menu transition-opacity [&>button]:size-5 group-hover/row:pointer-events-auto group-hover/row:opacity-100 group-focus-within/row:pointer-events-auto group-focus-within/row:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:static pointer-coarse:h-auto pointer-coarse:border-0 pointer-coarse:bg-transparent pointer-coarse:p-0 pointer-coarse:opacity-100 pointer-coarse:shadow-none">
      {children}
    </div>
  );
}
