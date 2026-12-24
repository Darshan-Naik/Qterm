import { CircleCheck } from "lucide-react";
import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/** Ticks a file off as looked at. */
export function ViewedButton({ viewed, onToggle }: { viewed: boolean; onToggle: () => void }) {
  return (
    <WithTooltip label={viewed ? "Mark as not viewed" : "Mark as viewed"}>
      <button
        type="button"
        aria-pressed={viewed}
        aria-label="Viewed"
        className={cn(
          "flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md hover:bg-accent",
          viewed ? "text-primary" : "text-muted-foreground hover:text-foreground",
        )}
        onClick={onToggle}
      >
        <CircleCheck className="size-3.5" />
      </button>
    </WithTooltip>
  );
}
