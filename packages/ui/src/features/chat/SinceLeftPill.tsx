import { ArrowDown } from "lucide-react";
import { cn } from "@/lib/utils";
import type { SinceLeft } from "./sinceLeft";

/** Shown to a reader who has scrolled up: what came in since, and the way to it. */
export function SinceLeftPill({
  since,
  raised,
  onGo,
}: {
  since: SinceLeft;
  /** Clear of the doodle at the foot of the conversation. */
  raised: boolean;
  onGo: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onGo}
      className={cn(
        "absolute left-1/2 z-20 flex max-w-[min(28rem,calc(100%-3rem))] -translate-x-1/2 items-center gap-1.5 rounded-full border bg-popover px-3 py-1 text-xs shadow-menu transition-colors hover:text-foreground focus-ring",
        since.urgent ? "border-status-waiting/60 font-medium text-foreground" : "border-border/60 text-muted-foreground",
        raised ? "bottom-11" : "bottom-2"
      )}
    >
      <ArrowDown className="size-3.5 shrink-0" />
      <span className="truncate">{since.label}</span>
    </button>
  );
}
