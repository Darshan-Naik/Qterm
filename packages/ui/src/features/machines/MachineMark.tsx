import { useMachine } from "@/lib/machines";
import { machineStatusLine } from "@/lib/machineNames";
import { MachineDot } from "./MachineDot";

/** How the app stands with a machine, as a dot that says so when pointed at. */
export function MachineMark({ machineId }: { machineId: string }) {
  const machine = useMachine(machineId);
  return <MachineDot status={machine?.status ?? "off"} title={machine ? machineStatusLine(machine) : "Not connected"} />;
}
