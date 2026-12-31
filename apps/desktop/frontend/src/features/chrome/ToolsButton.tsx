import { PanelRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { toggleToolsSidebar } from "@/features/sidebar/toolsToggle";
import { useShortcutLabel } from "@/hooks/useShortcutLabel";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";

export function ToolsButton() {
  const shown = useUI((s) => s.sidebars.right !== "hidden");
  const shortcut = useShortcutLabel("toggleToolsSidebar");
  const label = shown ? "Hide tools" : "Show tools";
  return (
    <WithTooltip label={label} shortcut={shortcut}>
      <Button
        size="icon"
        variant="ghost"
        data-bar-fixed="right"
        className={cn("size-7 shrink-0 rounded-md text-muted-foreground titlebar-no-drag", shown && "text-foreground/80")}
        aria-pressed={shown}
        aria-label={label}
        onClick={toggleToolsSidebar}
      >
        <PanelRight className="size-4" />
      </Button>
    </WithTooltip>
  );
}
