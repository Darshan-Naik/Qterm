import { ChevronRight } from "lucide-react";
import { CHEVRON_TURN } from "@/lib/motion";
import { NAV_ROW_FOCUS } from "@/lib/navRows";
import { cn } from "@/lib/utils";
import { vtKey } from "@/lib/viewTransition";

/** A status / recent section's heading; folds the section. */
export function InboxSectionHeader({
  label,
  count,
  folded,
  onToggle,
}: {
  label: string;
  count: number;
  folded: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={!folded}
      data-nav-row=""
      {...vtKey(`section-${label}`)}
      className={cn(
        "group/sec flex h-6 w-full min-w-0 cursor-pointer items-center gap-1 rounded-md px-2.5 text-meta font-medium uppercase tracking-wider text-muted-foreground/70 transition-colors hover:bg-hover hover:text-foreground",
        NAV_ROW_FOCUS
      )}
    >
      <span className="min-w-0 flex-1 truncate text-left">{label}</span>
      <span className="tabular-nums text-muted-foreground/70">{count}</span>
      <ChevronRight
        className={cn("size-3 shrink-0 opacity-60", CHEVRON_TURN, !folded && "rotate-90")}
        aria-hidden
      />
    </button>
  );
}
