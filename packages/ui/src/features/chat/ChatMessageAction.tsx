import type { LucideIcon } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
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
    <IconButton
      label={label}
      title={blocked || label}
      aria-disabled={blocked ? true : undefined}
      onClick={() => {
        if (!blocked) onClick();
      }}
      className={cn(
        blocked && "cursor-not-allowed opacity-50 hover:bg-transparent hover:text-muted-foreground active:scale-100"
      )}
    >
      <Icon />
    </IconButton>
  );
}
