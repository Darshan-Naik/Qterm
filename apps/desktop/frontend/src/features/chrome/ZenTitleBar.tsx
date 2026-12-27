import { Minimize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { handleTitlebarDoubleClick } from "@/lib/window";
import { shortcutLabelFor } from "@/lib/shortcuts";
import { setZenMode, useUI } from "@/store/ui";
import { useTabTitle } from "./useTabTitle";

/** Minimal drag region while zen mode hides the full chrome. */
export function ZenTitleBar() {
  const keybindings = useUI((s) => s.keybindings);
  const sessions = useUI((s) => s.sessions);
  const focusedSessionId = useUI((s) => s.focusedSessionId);
  const session = sessions.find((s) => s.id === focusedSessionId);
  const tabTitle = useTabTitle(focusedSessionId);
  const title = session?.name || tabTitle;
  const exitLabel = `Exit zen (${shortcutLabelFor("toggleZenMode", keybindings)})`;

  return (
    <header
      className="relative flex h-[var(--titlebar-height)] shrink-0 items-center border-b border-border/30 bg-background transition-[padding] duration-200 ease-out titlebar-drag"
      style={{ paddingLeft: "var(--traffic-inset)" }}
      onDoubleClick={handleTitlebarDoubleClick}
    >
      <div className="pointer-events-none absolute inset-x-0 flex justify-center px-24">
        <span className="truncate text-[12px] font-medium text-foreground/80">{title}</span>
      </div>
      <div className="ml-auto pr-2 titlebar-no-drag">
        <WithTooltip label={exitLabel}>
          <Button
            size="icon"
            variant="ghost"
            className="size-7 text-muted-foreground"
            aria-label="Exit zen mode"
            onClick={() => setZenMode(false)}
          >
            <Minimize2 className="size-3.5" />
          </Button>
        </WithTooltip>
      </div>
    </header>
  );
}
