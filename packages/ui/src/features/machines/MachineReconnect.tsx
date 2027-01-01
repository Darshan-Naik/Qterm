import { RefreshCw } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { useAwayMachine } from "@/lib/machines";
import { machineAway } from "@/lib/machineNames";
import { reachMachine } from "./manageMachine";

/**
 * At the end of a machine's row in the sidebar while it can't be reached: the way
 * back to it, always in view. It turns while that is under way, so the machine
 * doesn't look as if it were back.
 */
export function MachineReconnect({ machineId }: { machineId: string }) {
  const machine = useAwayMachine(machineId);
  if (!machine) return null;
  const { busy, title, action } = machineAway(machine);
  return busy ? (
    <span role="status" aria-label={title} title={title} className="flex size-6 shrink-0 items-center justify-center text-status-waiting">
      <RefreshCw aria-hidden className="size-3.5 animate-spin" />
    </span>
  ) : (
    <IconButton label={`${title}. ${action}`} onClick={() => reachMachine(machine)}>
      <RefreshCw />
    </IconButton>
  );
}
