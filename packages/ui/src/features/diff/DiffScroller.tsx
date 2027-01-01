import type { ReactNode, Ref, UIEvent } from "react";
import { cn } from "@/lib/utils";

/**
 * Holds rows that may be wider than the room there is: they scroll sideways as
 * one, under a gutter that stays. Wrapped rows need none of it.
 */
export function DiffScroller({
  columns,
  numbers,
  wrap = false,
  scrollerRef,
  onScroll,
  className,
  children,
}: {
  /** The longest line in characters (see longestLine). */
  columns: number;
  /** Columns of line numbers in the gutter. */
  numbers: 1 | 2;
  wrap?: boolean;
  scrollerRef?: Ref<HTMLDivElement>;
  onScroll?: (event: UIEvent<HTMLDivElement>) => void;
  className?: string;
  children: ReactNode;
}) {
  if (wrap) return <div className={className}>{children}</div>;
  return (
    <div
      ref={scrollerRef}
      onScroll={onScroll}
      // Jumping to a match leaves room for the gutter over it.
      className={cn("overflow-x-auto [container-type:inline-size]", numbers === 2 ? "scroll-pl-24" : "scroll-pl-14", className)}
    >
      <div className="min-w-full font-mono text-xs" style={{ width: rowWidth(columns, numbers) }}>
        {children}
      </div>
    </div>
  );
}

/** Room for the gutter (2.5rem a number, 1rem the sign) and the padding after the code. */
export const rowWidth = (columns: number, numbers: 1 | 2) => `calc(${columns}ch + ${numbers * 2.5 + 1.75}rem)`;
