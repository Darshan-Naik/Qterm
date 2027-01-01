import { ChevronRight } from "lucide-react";
import { CHEVRON_TURN } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { disclosureLeft } from "./treeGeometry";

/**
 * Fold triangle for a row with sub-sessions. It takes the icon's place while
 * the row is hovered and sits outside the row's click target, so folding
 * never also opens the session.
 */
export function SessionDisclosure({
  depth,
  expanded,
  count,
  onToggle,
}: {
  depth: number;
  expanded: boolean;
  count: number;
  onToggle: () => void;
}) {
  const label = expanded ? "Collapse sub-sessions" : `Expand ${count} sub-sessions`;
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={label}
      title={label}
      aria-expanded={expanded}
      style={{ left: disclosureLeft(depth) }}
      className="focus-ring absolute top-1/2 z-20 flex size-4 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-muted-foreground opacity-0 transition-[color,opacity] hover:text-foreground focus-visible:opacity-100 group-hover/row:opacity-100 pointer-coarse:size-10 pointer-coarse:-translate-x-3 pointer-coarse:opacity-100"
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
    >
      <ChevronRight className={cn("size-3", CHEVRON_TURN, expanded && "rotate-90")} />
    </button>
  );
}
