import type { ReactNode } from "react";
import { IconButton } from "@/components/ui/icon-button";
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
    <IconButton
      label={on ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
      size="md"
      aria-pressed={on}
      className={cn(on && "bg-accent text-foreground")}
      onClick={onClick}
    >
      {icon}
    </IconButton>
  );
}
