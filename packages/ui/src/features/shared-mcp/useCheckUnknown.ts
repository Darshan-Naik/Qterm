import { useEffect } from "react";
import { checkServer } from "./manageServers";
import type { SharedServer } from "./sharedServers";

/** Each once while the app is open: one that says nothing isn't asked for ever. */
const checked = new Set<string>();

/** Asks the servers nobody has asked yet, so the page says how they are doing without being told to. */
export function useCheckUnknown(machineId: string, servers: readonly SharedServer[] | undefined) {
  useEffect(() => {
    for (const { id, status } of servers ?? []) {
      const key = `${machineId}/${id}`;
      if (status !== "unknown" || checked.has(key)) continue;
      checked.add(key);
      void checkServer(machineId, id);
    }
  }, [machineId, servers]);
}
