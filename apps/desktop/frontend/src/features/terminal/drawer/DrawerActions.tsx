import { ChevronDown, Columns2, PanelRight, Plus } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { withKeys } from "@/components/ui/hint";
import { useShortcutLabel } from "@/hooks/useShortcutLabel";
import { closeTerminalDrawer } from "@/lib/terminalPanel";
import { newTerminalIn, splitTerminalIn } from "./drawerCommands";
import { railShown } from "./railShown";

/** The controls at the end of the bottom panel's strip. */
export function DrawerActions({
  scope,
  hasClosed,
  forcedRail = false,
}: {
  scope: string;
  /** Terminals still run without a tab, which only the list shows. */
  hasClosed: boolean;
  /** Shown automatically while every tab is closed so parked terminals stay reachable. */
  forcedRail?: boolean;
}) {
  const listed = railShown.useValue();
  const shown = listed || forcedRail;
  const hideKeys = useShortcutLabel("toggleTerminal");
  return (
    <div className="flex shrink-0 items-center gap-0.5 border-l border-border/60 px-1.5">
      <IconButton label="New terminal" onClick={() => newTerminalIn(scope)}>
        <Plus />
      </IconButton>
      <IconButton label="Split terminal" onClick={() => splitTerminalIn(scope)}>
        <Columns2 />
      </IconButton>
      <IconButton
        label={shown ? "Hide terminal list" : "Show terminal list"}
        aria-pressed={shown}
        active={shown}
        disabled={forcedRail}
        onClick={railShown.toggle}
        className="relative"
      >
        <PanelRight />
        {!shown && hasClosed ? (
          <span aria-hidden className="pointer-events-none absolute right-0.5 top-0.5 size-1.5 rounded-full bg-primary" />
        ) : null}
      </IconButton>
      <IconButton label={withKeys("Hide terminal panel", hideKeys)} onClick={closeTerminalDrawer}>
        <ChevronDown />
      </IconButton>
    </div>
  );
}
