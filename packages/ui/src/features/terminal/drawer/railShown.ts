import { createDeviceFlag } from "@/lib/deviceFlag";

/** Whether the list of terminals stands beside the bottom panel's tabs. */
export const railShown = createDeviceFlag("qterm.terminalRailOpen", false);
