import { Globe } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { shortcutLabelFor } from "@/lib/shortcuts";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { toggleBrowserPanel } from "./open";
import { browserProjectOf } from "./project";

/**
 * Top-bar affordance only: open or hide the browser surface.
 * URL, tabs, Go, and reload live inside BrowserPanel / the browser window.
 */
export function BrowserTopChrome() {
  const browserPanel = useUI((s) => s.browserPanel);
  const keybindings = useUI((s) => s.keybindings);
  const projectId = useUI(browserProjectOf);

  const open = !!browserPanel;
  const label = `${open ? "Hide browser" : "Open browser"} (${shortcutLabelFor("browserPanel", keybindings)})`;

  return (
    <div className="flex shrink-0 items-center titlebar-no-drag">
      <WithTooltip label={label}>
        <Button
          size="icon"
          variant="ghost"
          className={cn(
            "size-7 shrink-0",
            open ? "bg-accent text-accent-foreground" : "text-foreground/80"
          )}
          aria-pressed={open}
          aria-label={open ? "Hide browser" : "Open browser"}
          onClick={() => toggleBrowserPanel(projectId)}
        >
          <Globe className="size-3.5" />
        </Button>
      </WithTooltip>
    </div>
  );
}
