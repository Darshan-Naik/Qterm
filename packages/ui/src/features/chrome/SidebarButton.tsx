import { PanelLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { useShortcutLabel } from "@/hooks/useShortcutLabel";
import { toggleLeftSidebar } from "@/lib/sidebars";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { SidebarAttentionDot } from "./SidebarAttentionDot";

export function SidebarButton() {
  const shown = useUI((s) => s.sidebars.left !== "hidden");
  const shortcut = useShortcutLabel("toggleSidebar");
  const label = shown ? "Hide sidebar" : "Show sidebar";
  return (
    <WithTooltip label={label} shortcut={shortcut}>
      <Button
        size="icon"
        variant="ghost"
        data-bar-fixed="left"
        className={cn(
          "relative size-7 shrink-0 rounded-md text-muted-foreground titlebar-no-drag",
          shown && "text-foreground/80"
        )}
        aria-pressed={shown}
        aria-label={label}
        onClick={toggleLeftSidebar}
      >
        <PanelLeft className="size-4" />
        {shown ? null : <SidebarAttentionDot />}
      </Button>
    </WithTooltip>
  );
}
