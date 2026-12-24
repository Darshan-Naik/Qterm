import { cn } from "@/lib/utils";

/** The line that shows where a dragged item lands. */
export function BarDropMark({ className }: { className: string }) {
  return (
    <span
      aria-hidden
      className={cn("pointer-events-none absolute inset-y-1 w-0.5 rounded-full bg-primary", className)}
    />
  );
}
