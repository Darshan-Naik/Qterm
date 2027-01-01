import * as React from "react";
import { cn } from "@/lib/utils";

/** Keycap chip for a formatted shortcut ("⌘⇧K"), in the UI font: ⌘ and ⌥ can barely be read in a mono one. */
export function Kbd({ className, children, ...props }: React.ComponentProps<"kbd">) {
  if (children == null || children === "") return null;
  return (
    <kbd
      className={cn(
        "inline-flex pointer-coarse:hidden h-5 shrink-0 items-center justify-center rounded border border-border bg-muted/40 px-1.5 font-sans text-meta font-medium leading-none tracking-wide text-foreground/80",
        className
      )}
      {...props}
    >
      {children}
    </kbd>
  );
}
