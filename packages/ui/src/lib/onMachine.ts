import { Call } from "@/engine/runtime";

/**
 * Asks a computer's own app something: this one's, or with a `machineId` that
 * machine's. For the calls that don't name what they are about (its agents, its
 * settings); one about a session or a project finds its way by itself.
 */
export function callOn<T>(machineId: string, method: string, ...args: unknown[]): Promise<T> {
  return machineId
    ? (Call.ByName("main.App.MachineCall", machineId, method, args) as Promise<T>)
    : (Call.ByName(`main.App.${method}`, ...args) as Promise<T>);
}
