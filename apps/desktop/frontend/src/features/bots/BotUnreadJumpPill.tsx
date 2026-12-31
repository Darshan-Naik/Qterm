import { ArrowDown } from "lucide-react";
import { cn } from "@/lib/utils";

/** Floating jump-to-new affordance when a bot's unread replies sit below the fold. */
export function BotUnreadJumpPill({
  count,
  onClick,
  className,
}: {
  count: number;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-popover px-3 py-1 text-xs font-medium text-primary shadow-menu transition-colors hover:bg-hover focus-ring",
        className
      )}
    >
      <span>{count === 1 ? "New reply" : `${count} new replies`}</span>
      <ArrowDown className="size-3 shrink-0" />
    </button>
  );
}
