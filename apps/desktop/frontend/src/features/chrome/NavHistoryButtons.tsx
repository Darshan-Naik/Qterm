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
import { shortcutLabelFor } from "@/lib/shortcuts";
import { useUI } from "@/store/ui";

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
  const keybindings = useUI((s) => s.keybindings);
  const flags = useSyncExternalStore(subscribeNavHistory, navFlags, navFlags);
  const backLabel = `Back (${shortcutLabelFor("navigateBack", keybindings)})`;
  const forwardLabel = `Forward (${shortcutLabelFor("navigateForward", keybindings)})`;

  return (
    <div className="flex shrink-0 items-center gap-0.5 titlebar-no-drag">
      <WithTooltip label={backLabel}>
        <Button
          size="icon"
          variant="ghost"
          className="size-7 text-muted-foreground"
          disabled={!flags.back}
          aria-label="Back"
          onClick={() => navigateBack()}
        >
          <ChevronLeft className="size-3.5" />
        </Button>
      </WithTooltip>
      <WithTooltip label={forwardLabel}>
        <Button
          size="icon"
          variant="ghost"
          className="size-7 text-muted-foreground"
          disabled={!flags.forward}
          aria-label="Forward"
          onClick={() => navigateForward()}
        >
          <ChevronRight className="size-3.5" />
        </Button>
      </WithTooltip>
    </div>
  );
}
