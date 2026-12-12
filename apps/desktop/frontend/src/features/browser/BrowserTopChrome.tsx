import { Globe } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { DEFAULT_SCOPE, isUnbound } from "@/lib/sessions";
import { shortcutLabelFor } from "@/lib/shortcuts";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { toggleBrowserPanel } from "./open";

/**
 * Top-bar affordance only: open or hide the browser surface.
 * URL, tabs, Go, and reload live inside BrowserPanel / the browser window.
 */
export function BrowserTopChrome() {
  const browserPanel = useUI((s) => s.browserPanel);
  const keybindings = useUI((s) => s.keybindings);
  const projectId = useUI((s) => {
    if (s.browserPanel?.projectId) return s.browserPanel.projectId;
    const session = s.sessions.find((x) => x.id === s.focusedSessionId);
    if (session && !isUnbound(session.projectId)) return session.projectId;
    if (s.activeScope && !isUnbound(s.activeScope) && s.projects.some((p) => p.id === s.activeScope)) {
      return s.activeScope;
    }
    return s.projects[0]?.id ?? DEFAULT_SCOPE;
  });

  const open = !!browserPanel;
  const label = `${open ? "Hide browser" : "Open browser"} (${shortcutLabelFor("browserPanel", keybindings)})`;

  return (
    <div className="flex shrink-0 items-center titlebar-no-drag">
      <WithTooltip label={label}>
        <Button
          size="icon"
          variant="ghost"
          className={cn(
            "size-7 shrink-0 text-muted-foreground",
            open && "bg-accent/60 text-foreground"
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
