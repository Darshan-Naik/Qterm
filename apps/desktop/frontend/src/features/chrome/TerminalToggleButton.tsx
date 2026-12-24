import { SquareTerminal } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useBarPlacement } from "@/components/bar-item";
import { WithTooltip } from "@/components/ui/tooltip";
import {
  isTerminalPanelOpen,
  resolveTerminalDrawerScope,
  toggleProjectTerminal,
} from "@/lib/terminalPanel";
import { useShortcutLabel } from "@/hooks/useShortcutLabel";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";

/** Toggle the bottom terminal panel for the active project (or Home). */
export function TerminalToggleButton() {
  const open = useUI(isTerminalPanelOpen);
  const { side } = useBarPlacement();
  const shortcut = useShortcutLabel("toggleTerminal");
  const scope = useUI(resolveTerminalDrawerScope);

  const onClick = () => {
    void toggleProjectTerminal(scope).catch((e) =>
      toast.error(String((e as { message?: string })?.message || e || "Could not open a terminal"))
    );
  };

  return (
    <WithTooltip label={open ? "Hide terminal" : "Terminal"} shortcut={shortcut} side={side}>
      <Button
        size="icon"
        variant="ghost"
        aria-label="Toggle terminal"
        aria-pressed={open}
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
