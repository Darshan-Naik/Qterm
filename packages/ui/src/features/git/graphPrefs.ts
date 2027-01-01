import { createDeviceFlag } from "@/lib/deviceFlag";
import { readDeviceNumber, writeDevice } from "@/lib/deviceStore";

/** Whether the git panel's graph is unfolded. Folded, no history is read. */
export const graphOpen = createDeviceFlag("qterm.gitGraphOpen", false);

const HEIGHT_KEY = "qterm.gitGraphHeight";
export const GRAPH_MIN_HEIGHT = 120;
export const GRAPH_MAX_HEIGHT = 900;

export const readGraphHeight = () => readDeviceNumber(HEIGHT_KEY, 280, GRAPH_MIN_HEIGHT, GRAPH_MAX_HEIGHT);
export const saveGraphHeight = (px: number) => writeDevice(HEIGHT_KEY, String(px));
