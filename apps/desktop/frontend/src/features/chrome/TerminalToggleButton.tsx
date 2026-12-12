import { SquareTerminal } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { selectActiveProjectId } from "@/lib/activeProject";
import { isTerminalPanelOpen, toggleProjectTerminal } from "@/lib/terminalPanel";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";

/** Opens a plain shell for the active project under the work in front, or puts it away. */
export function TerminalToggleButton() {
  const projectId = useUI(selectActiveProjectId);
  const open = useUI((s) => isTerminalPanelOpen(s, projectId));
  const disabled = !projectId;

  const onClick = () => {
    if (!projectId) return;
    void toggleProjectTerminal(projectId).catch((e) =>
      toast.error(String((e as { message?: string })?.message || e || "Could not open a terminal"))
    );
  };

  return (
    <WithTooltip label={open ? "Hide terminal" : "Terminal"}>
      <Button
        size="icon"
        variant="ghost"
        aria-label="Toggle terminal"
        aria-pressed={open}
        disabled={disabled}
        className={cn(
          "size-7 shrink-0 rounded-md titlebar-no-drag",
          open ? "bg-accent text-accent-foreground" : "text-foreground/80"
        )}
        onClick={onClick}
      >
        <SquareTerminal className="size-3.5" />
      </Button>
    </WithTooltip>
  );
}
