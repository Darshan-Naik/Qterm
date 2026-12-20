import type { ReactNode } from "react";
import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/** Shows or hides one pane of the team view. */
export function OrchestratorViewPaneToggle({
  label,
  on,
  icon,
  onClick,
}: {
  label: string;
  on: boolean;
  icon: ReactNode;
  onClick: () => void;
}) {
  return (
    <WithTooltip label={on ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}>
      <button
        type="button"
        aria-pressed={on}
        className={cn(
          "inline-flex size-7 items-center justify-center rounded-md transition-colors",
          on ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground"
        )}
        onClick={onClick}
      >
        {icon}
      </button>
    </WithTooltip>
  );
}
