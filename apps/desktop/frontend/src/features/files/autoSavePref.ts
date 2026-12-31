import { createDeviceFlag } from "@/lib/deviceFlag";

/** Saves an edited file after a short pause. Set in Settings. */
export const editorAutoSave = createDeviceFlag("qterm.editorAutoSave", false);
