import { ArrowLeft, ArrowRight, MousePointerClick, RotateCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { BrowserAddressBar } from "./BrowserAddressBar";
import { BrowserMenu } from "./BrowserMenu";
import { runTabCommand } from "./actions";
import type { BrowserTab } from "./types";

type BrowserToolbarProps = {
  tab: BrowserTab | null;
  picking: boolean;
  focusToken: number;
  undocked: boolean;
  onSubmit: (input: string) => void;
  onNewTab: () => void;
  onFind: () => void;
  onTogglePick: () => void;
  onCloseBrowser: () => void;
};

/** Back, forward, reload or stop, the address, annotate and the overflow menu. */
export function BrowserToolbar({
  tab,
  picking,
  focusToken,
  undocked,
  onSubmit,
  onNewTab,
  onFind,
  onTogglePick,
  onCloseBrowser,
}: BrowserToolbarProps) {
  const blank = !tab || tab.url === "about:blank";
  const live = !!tab && tab.inApp && !tab.poppedOut && !blank;
  const icon = "size-7 shrink-0 text-muted-foreground";
  return (
    <div className="flex h-10 shrink-0 items-center gap-1 border-b border-border/60 bg-panel px-2">
      <WithTooltip label="Back">
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className={icon}
          aria-label="Back"
          disabled={!live || !tab?.canGoBack}
          onClick={() => tab && runTabCommand(tab.id, "back")}
        >
          <ArrowLeft className="size-3.5" />
        </Button>
      </WithTooltip>
      <WithTooltip label="Forward">
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className={icon}
          aria-label="Forward"
          disabled={!live || !tab?.canGoForward}
          onClick={() => tab && runTabCommand(tab.id, "forward")}
        >
          <ArrowRight className="size-3.5" />
        </Button>
      </WithTooltip>
      <WithTooltip label={tab?.loading ? "Stop" : "Reload"}>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className={icon}
          aria-label={tab?.loading ? "Stop" : "Reload"}
          disabled={!live && !tab?.loading}
          onClick={() => tab && runTabCommand(tab.id, tab.loading ? "stop" : "reload")}
        >
          {tab?.loading ? <X className="size-3.5" /> : <RotateCw className="size-3.5" />}
        </Button>
      </WithTooltip>
      <BrowserAddressBar url={tab?.url ?? ""} focusToken={focusToken} onSubmit={onSubmit} />
      <WithTooltip label={picking ? "Stop annotating" : "Annotate for the agent"}>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label="Annotate for the agent"
          aria-pressed={picking}
          className={cn(icon, picking && "bg-accent text-foreground")}
          disabled={!live}
          onClick={onTogglePick}
        >
          <MousePointerClick className="size-3.5" />
        </Button>
      </WithTooltip>
      <BrowserMenu
        tab={tab}
        undocked={undocked}
        onNewTab={onNewTab}
        onFind={onFind}
        onCloseBrowser={onCloseBrowser}
      />
    </div>
  );
}
