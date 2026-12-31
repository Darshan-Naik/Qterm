import { Globe } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { withKeys } from "@/components/ui/hint";
import { useShortcutLabel } from "@/hooks/useShortcutLabel";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { openBlankTab } from "./actions";
import { browserTabId, openBrowserPanel } from "./open";
import { browserProjectOf } from "./project";
import { useBrowserTabs } from "./tabsStore";

/**
 * Top-bar browser button: opens the browser as a workspace tab when closed,
 * and creates a new browser tab each time it is clicked while active. A dot
 * says the agent is at work in a page that isn't on show.
 */
export function BrowserTopChrome() {
  const projectId = useUI(browserProjectOf);
  const tabId = browserTabId(projectId);
  const open = useUI((s) => s.focusedSessionId === tabId || s.browserPanel?.projectId === projectId);
  const tabs = useBrowserTabs(projectId);
  const agent = !open && tabs.some((t) => t.agent);
  const shortcut = useShortcutLabel("browserPanel");

  const label = open ? "New browser tab" : withKeys(agent ? "Open browser · the agent is using it" : "Open browser", shortcut);
  return (
    <IconButton
      label={label}
      size="md"
      active={open}
      className={cn("relative titlebar-no-drag", !open && "text-foreground/80")}
      onClick={() => {
        if (open || tabs.length === 0) void openBlankTab(projectId);
        if (!open) openBrowserPanel(projectId);
      }}
    >
      <Globe />
      {agent ? <span className="absolute right-1 top-1 size-1.5 rounded-full bg-status-running" /> : null}
    </IconButton>
  );
}
