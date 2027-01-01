import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** The name of a group of rows in a palette. */
export function PaletteSectionLabel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("px-2.5 pb-1 pt-2 text-meta font-medium text-muted-foreground first:pt-1", className)}>
      {children}
    </div>
  );
}
