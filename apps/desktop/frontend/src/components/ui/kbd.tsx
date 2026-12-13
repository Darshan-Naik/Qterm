import * as React from "react";
import { cn } from "@/lib/utils";

/** Keycap chip for a formatted shortcut ("⌘⇧K"). */
export function Kbd({ className, children, ...props }: React.ComponentProps<"kbd">) {
  if (children == null || children === "") return null;
  return (
    <kbd
      className={cn(
        "inline-flex h-5 shrink-0 items-center justify-center rounded border border-border bg-muted/40 px-1.5 font-mono text-[10px] font-medium leading-none text-foreground/80",
        className
      )}
      {...props}
    >
      {children}
    </kbd>
  );
}
