import type { ReactNode } from "react";
import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export function ToolbarToggle({
  label,
  active,
  onClick,
  children,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <WithTooltip label={label}>
      <button
        type="button"
        aria-label={label}
        aria-pressed={active}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onClick}
        className={cn(
          "flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
          active && "bg-primary/15 text-foreground",
        )}
      >
        {children}
      </button>
    </WithTooltip>
  );
}
