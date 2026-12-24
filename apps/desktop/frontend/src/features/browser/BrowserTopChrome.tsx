import { Globe } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useBarPlacement } from "@/components/bar-item";
import { WithTooltip } from "@/components/ui/tooltip";
import { useShortcutLabel } from "@/hooks/useShortcutLabel";
import { cn } from "@/lib/utils";
import { uiStore, useUI } from "@/store/ui";
import { openInBrowserTab } from "./actions";
import { openBrowserPanel } from "./open";
import { browserProjectOf } from "./project";
import { getBrowserTabs } from "./tabsStore";

/**
 * Top-bar browser button: opens the browser panel when closed, and creates a
 * new browser tab each time it is clicked while open.
 */
export function BrowserTopChrome() {
  const browserPanel = useUI((s) => s.browserPanel);
  const projectId = useUI(browserProjectOf);

  const open = !!browserPanel;
  const shortcut = useShortcutLabel("browserPanel");
  const { side } = useBarPlacement();

  const onClick = () => {
    const alreadyOpen = uiStore.get().browserPanel?.projectId === projectId;
    openBrowserPanel(projectId);
    if (alreadyOpen || getBrowserTabs(projectId).length === 0) {
      void openInBrowserTab(projectId, "about:blank");
    }
  };

  return (
    <WithTooltip
      label={open ? "New browser tab" : "Open browser"}
      shortcut={open ? undefined : shortcut}
      side={side}
    >
      <Button
        size="icon"
        variant="ghost"
        className={cn(
          "size-7 shrink-0 titlebar-no-drag",
          open ? "bg-accent/70 text-accent-foreground" : "text-foreground/80"
        )}
        aria-label={open ? "New browser tab" : "Open browser"}
        onClick={onClick}
      >
        <Globe className="size-3.5" />
      </Button>
    </WithTooltip>
  );
}
