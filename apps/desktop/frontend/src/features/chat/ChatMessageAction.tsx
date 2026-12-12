import type { LucideIcon } from "lucide-react";
import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/**
 * A small icon action beside a message, named in a tooltip. Blocked, it still
 * shows the tooltip, saying why, and ignores the click: a disabled button
 * would swallow the hover that explains it.
 */
export function ChatMessageAction({
  label,
  icon: Icon,
  blocked,
  onClick,
}: {
  label: string;
  icon: LucideIcon;
  blocked?: string;
  onClick: () => void;
}) {
  return (
    <WithTooltip label={blocked || label} side="top">
      <button
        type="button"
        aria-label={label}
        aria-disabled={blocked ? true : undefined}
        onClick={() => {
          if (!blocked) onClick();
        }}
        className={cn(
          "flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors",
          blocked ? "cursor-not-allowed opacity-50" : "hover:bg-muted/70 hover:text-foreground"
        )}
      >
        <Icon className="size-3" />
      </button>
    </WithTooltip>
  );
}
