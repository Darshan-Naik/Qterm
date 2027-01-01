import { useEffect } from "react";
import { createDeviceFlag } from "@/lib/deviceFlag";
import { useUI } from "@/store/ui";

const done = createDeviceFlag("qterm.firstRunDone", false);

/** Something was started: what the New tab says to a newcomer goes for good. */
export const markFirstRunDone = () => done.set(true);

/** Whether this is someone new to the app: no project and no session yet, nor ever before. */
export function useIsFirstRun(): boolean {
  const isDone = done.useValue();
  const begun = useUI((s) => s.projects.length > 0 || s.sessions.length > 0);
  useEffect(() => {
    if (begun) markFirstRunDone();
  }, [begun]);
  return !isDone && !begun;
}
