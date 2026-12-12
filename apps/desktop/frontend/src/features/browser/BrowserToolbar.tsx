import { ArrowLeft, ArrowRight, MessageSquarePlus, RotateCw, X } from "lucide-react";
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
  onSubmit: (input: string) => void;
  onFind: () => void;
  onTogglePick: () => void;
};

/** Back, forward, reload or stop, the address, comments and the menu. */
export function BrowserToolbar({ tab, picking, focusToken, onSubmit, onFind, onTogglePick }: BrowserToolbarProps) {
  const live = !!tab && tab.inApp && !tab.poppedOut;
  const icon = "size-7 shrink-0 text-muted-foreground";
  return (
    <div className="flex h-9 shrink-0 items-center gap-0.5 px-1.5">
      <WithTooltip label="Back">
        <Button type="button" size="icon" variant="ghost" className={icon} aria-label="Back"
          disabled={!live || !tab?.canGoBack} onClick={() => tab && runTabCommand(tab.id, "back")}>
          <ArrowLeft className="size-3.5" />
        </Button>
      </WithTooltip>
      <WithTooltip label="Forward">
        <Button type="button" size="icon" variant="ghost" className={icon} aria-label="Forward"
          disabled={!live || !tab?.canGoForward} onClick={() => tab && runTabCommand(tab.id, "forward")}>
          <ArrowRight className="size-3.5" />
        </Button>
      </WithTooltip>
      <WithTooltip label={tab?.loading ? "Stop" : "Reload"}>
        <Button type="button" size="icon" variant="ghost" className={icon} aria-label={tab?.loading ? "Stop" : "Reload"}
          disabled={!live} onClick={() => tab && runTabCommand(tab.id, tab.loading ? "stop" : "reload")}>
          {tab?.loading ? <X className="size-3.5" /> : <RotateCw className="size-3.5" />}
        </Button>
      </WithTooltip>
      <BrowserAddressBar url={tab?.url ?? ""} focusToken={focusToken} onSubmit={onSubmit} />
      <WithTooltip label={picking ? "Stop commenting" : "Comment on an element"}>
        <Button type="button" size="icon" variant="ghost" aria-label="Comment on an element" aria-pressed={picking}
          className={cn(icon, picking && "bg-accent text-foreground")} disabled={!live} onClick={onTogglePick}>
          <MessageSquarePlus className="size-3.5" />
        </Button>
      </WithTooltip>
      {tab ? <BrowserMenu tab={tab} onFind={onFind} /> : null}
    </div>
  );
}
