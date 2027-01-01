import { cn } from "@/lib/utils";

/** Where a dragged tab goes when it is let go of: on one side of the tab it is over. */
export function TabDropMark({ place }: { place: "before" | "after" }) {
  return (
    <span
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-y-1 z-20 w-0.5 rounded-full bg-primary",
        place === "before" ? "left-0" : "right-0"
      )}
    />
  );
}
