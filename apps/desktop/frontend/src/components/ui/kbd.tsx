import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Compact keyboard shortcut chip for palettes, tooltips, and menus. */
export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        "inline-flex h-5 items-center justify-center rounded border border-border bg-muted/40 px-1.5 font-mono text-[10px] font-medium leading-none text-muted-foreground",
        className,
      )}
    >
      {children}
    </kbd>
  );
}
