import { createDeviceFlag } from "@/lib/deviceFlag";

/** Saves an edited file after a short pause. Set in the editor's toolbar and in Settings. */
export const editorAutoSave = createDeviceFlag("qterm.editorAutoSave", false);
