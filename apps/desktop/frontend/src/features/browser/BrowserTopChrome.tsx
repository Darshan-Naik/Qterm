import { Globe } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { isUnbound } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { toggleBrowserPanel } from "./open";

/**
 * Top-bar affordance only: open or hide the browser surface.
 * URL, tabs, Go, and reload live inside BrowserPanel / the browser window.
 */
export function BrowserTopChrome() {
  const browserPanel = useUI((s) => s.browserPanel);
  const projects = useUI((s) => s.projects);
  const sessions = useUI((s) => s.sessions);
  const focusedSessionId = useUI((s) => s.focusedSessionId);
  const activeScope = useUI((s) => s.activeScope);

  const projectId =
    browserPanel?.projectId ||
    (() => {
      const session = sessions.find((x) => x.id === focusedSessionId);
      if (session && !isUnbound(session.projectId)) return session.projectId;
      if (activeScope && !isUnbound(activeScope) && projects.some((p) => p.id === activeScope)) {
        return activeScope;
      }
      return projects[0]?.id ?? null;
    })();

  const open = !!browserPanel;

  return (
    <div className="flex shrink-0 items-center titlebar-no-drag">
      <WithTooltip label={open ? "Hide browser" : "Open browser"}>
        <Button
          size="icon"
          variant="ghost"
          className={cn(
            "size-7 shrink-0 text-muted-foreground",
            open && "bg-accent/60 text-foreground"
          )}
          aria-pressed={open}
          aria-label={open ? "Hide browser" : "Open browser"}
          disabled={!projectId}
          onClick={() => {
            if (!projectId) return;
            toggleBrowserPanel(projectId);
          }}
        >
          <Globe className="size-3.5" />
        </Button>
      </WithTooltip>
    </div>
  );
}
