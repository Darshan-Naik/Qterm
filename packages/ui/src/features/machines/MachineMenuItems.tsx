import { EyeOff, FolderPlus, Settings, SquareTerminal, Unplug } from "lucide-react";
import { ContextMenuItem, ContextMenuSeparator } from "@/components/ui/context-menu";
import { useMachine } from "@/lib/machines";
import { MachineAwayMenuItems } from "./MachineAwayMenuItems";
import { openMachineFolder } from "./machineDialogs";
import { disconnectMachine, listMachine, openTerminalOn } from "./manageMachine";
import { openMachineSettings } from "./shownMachine";

/** The menu of a machine's row in the sidebar. */
export function MachineMenuItems({ machineId }: { machineId: string }) {
  const machine = useMachine(machineId);
  if (!machine) return null;
  return (
    <>
      {machine.status === "connected" ? (
        <>
          <ContextMenuItem onClick={() => openMachineFolder(machineId)}>
            <FolderPlus className="size-3.5" />
            Add project
          </ContextMenuItem>
          <ContextMenuItem onClick={() => void openTerminalOn(machine)}>
            <SquareTerminal className="size-3.5" />
            Open terminal
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem onClick={() => openMachineSettings(machineId)}>
            <Settings className="size-3.5" />
            Machine settings
          </ContextMenuItem>
          <ContextMenuItem onClick={() => disconnectMachine(machine)}>
            <Unplug className="size-3.5" />
            Disconnect
          </ContextMenuItem>
        </>
      ) : (
        <MachineAwayMenuItems machine={machine} />
      )}
      <ContextMenuItem onClick={() => listMachine(machine, false)}>
        <EyeOff className="size-3.5" />
        Hide from sidebar
      </ContextMenuItem>
    </>
  );
}
