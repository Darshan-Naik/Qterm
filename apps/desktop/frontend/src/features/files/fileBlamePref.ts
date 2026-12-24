import { createDeviceFlag } from "@/lib/deviceFlag";

const lineBlame = createDeviceFlag("qterm:line-blame", false);

export const useLineBlameEnabled = lineBlame.useValue;
export const toggleLineBlame = lineBlame.toggle;
