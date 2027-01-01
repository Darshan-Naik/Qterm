import { useSyncExternalStore } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import {
  canNavigateBack,
  canNavigateForward,
  navigateBack,
  navigateForward,
  subscribeNavHistory,
} from "@/lib/navHistory";
import { useShortcutLabel } from "@/hooks/useShortcutLabel";

let cachedFlags = { back: false, forward: false };

function navFlags() {
  const back = canNavigateBack();
  const forward = canNavigateForward();
  if (cachedFlags.back === back && cachedFlags.forward === forward) return cachedFlags;
  cachedFlags = { back, forward };
  return cachedFlags;
}

/** Top-bar back / forward for in-app session, view, and panel history. */
export function NavHistoryButtons() {
  const flags = useSyncExternalStore(subscribeNavHistory, navFlags, navFlags);
  const backShortcut = useShortcutLabel("navigateBack");
  const forwardShortcut = useShortcutLabel("navigateForward");

  return (
    <div data-bar-nav="" className="flex shrink-0 items-center titlebar-no-drag">
      <WithTooltip label="Back" shortcut={backShortcut}>
        <Button
          size="icon"
          variant="ghost"
          className="size-7 text-foreground/80 disabled:text-muted-foreground/40 disabled:hover:bg-transparent"
          disabled={!flags.back}
          aria-label="Back"
          onClick={() => navigateBack()}
        >
          <ChevronLeft className="size-4" />
        </Button>
      </WithTooltip>
      <WithTooltip label="Forward" shortcut={forwardShortcut}>
        <Button
          size="icon"
          variant="ghost"
          className="size-7 text-foreground/80 disabled:text-muted-foreground/40 disabled:hover:bg-transparent"
          disabled={!flags.forward}
          aria-label="Forward"
          onClick={() => navigateForward()}
        >
          <ChevronRight className="size-4" />
        </Button>
      </WithTooltip>
    </div>
  );
}
