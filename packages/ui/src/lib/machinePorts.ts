import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { MachineForward, MachinePorts } from "../../wailsjs/go/main/App";
import { EventsOn } from "../../wailsjs/runtime/runtime";
import { errorMessage } from "./errorMessage";

/** A port of a machine's that is opened on this computer. */
export type PortForward = { port: number; local: number; open: boolean; problem?: string };
/** A server the user has running on a machine. */
export type PortServer = { port: number; program?: string; folder?: string };

export type PortsOfMachine = { forwards: PortForward[]; servers: PortServer[] };

/** What runs on a machine and what of it is open here, kept current while shown. Undefined until known. */
export function useMachinePorts(machineId: string): { ports: PortsOfMachine | undefined; reload: () => Promise<void> } {
  const [ports, setPorts] = useState<PortsOfMachine>();
  const reload = useCallback(async () => {
    const now = (await MachinePorts(machineId).catch(() => null)) as PortsOfMachine | null;
    if (now) setPorts({ forwards: now.forwards ?? [], servers: now.servers ?? [] });
  }, [machineId]);
  useEffect(() => {
    void reload();
    // Servers start and stop with nobody to say so.
    const timer = window.setInterval(() => {
      if (!document.hidden) void reload();
    }, 10_000);
    const off = EventsOn("machine:ports", (id: string) => {
      if (id === machineId) void reload();
    });
    return () => {
      window.clearInterval(timer);
      off();
    };
  }, [machineId, reload]);
  return { ports, reload };
}

/** Opens a port of a machine's on this computer, then hands over the one that leads to it. */
export async function openMachinePort(machineId: string, port: number, then: (local: number) => void): Promise<void> {
  // Said only when it takes long enough to wonder: one that is open already is there at once.
  let waiting: string | number | undefined;
  const slow = window.setTimeout(() => (waiting = toast.loading(`Opening port ${port}…`)), 400);
  try {
    const f = (await MachineForward(machineId, port, 0)) as PortForward;
    then(f.local);
  } catch (e) {
    toast.error(errorMessage(e, `Couldn't open port ${port}`));
  } finally {
    window.clearTimeout(slow);
    if (waiting !== undefined) toast.dismiss(waiting);
  }
}
