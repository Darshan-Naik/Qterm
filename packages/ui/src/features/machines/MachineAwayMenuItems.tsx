import { RefreshCw, Settings } from "lucide-react";
import { ContextMenuItem } from "@/components/ui/context-menu";
import { machineAway, type Machine } from "@/lib/machineNames";
import { reachMachine } from "./manageMachine";
import { openMachineSettings } from "./shownMachine";

/** In the menu of something on a machine that can't be reached, in place of what can't be done with it. */
export function MachineAwayMenuItems({ machine }: { machine: Machine }) {
  const { title, action } = machineAway(machine);
  return (
    <>
      <div className="px-2 py-1 text-meta text-muted-foreground">{title}</div>
      {action ? (
        <ContextMenuItem onClick={() => reachMachine(machine)}>
          <RefreshCw className="size-3.5" />
          {action}
        </ContextMenuItem>
      ) : null}
      <ContextMenuItem onClick={() => openMachineSettings(machine.id)}>
        <Settings className="size-3.5" />
        Machine settings
      </ContextMenuItem>
    </>
  );
}
