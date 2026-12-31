import { createDeviceFlag } from "@/lib/deviceFlag";

/** Whether the git panel's stashes are unfolded. */
export const stashesOpen = createDeviceFlag("qterm.gitStashesOpen", true);
