import type { ReactNode } from "react";

/** What a palette says instead of rows: nothing found, still loading. */
export function PaletteEmpty({ children }: { children: ReactNode }) {
  return <div className="px-3 py-8 text-center text-xs text-muted-foreground">{children}</div>;
}
