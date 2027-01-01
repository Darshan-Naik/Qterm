import { createDeviceFlag } from "@/lib/deviceFlag";

/** Whether long lines wrap in the editor: ⌥Z turns it, for every file. */
export const editorWordWrap = createDeviceFlag("qterm.editorWordWrap", false);
