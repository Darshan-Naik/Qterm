import { useEffect } from "react";
import { GetConfig } from "../../wailsjs/go/main/App";
import { EventsOn } from "../../wailsjs/runtime/runtime";
import { applyMotionChoice } from "@/lib/motion";

/** Keep this window's `html[data-motion]` on the saved motion choice. */
export function useMotionSync() {
  useEffect(() => {
    let alive = true;
    void GetConfig()
      .then((cfg) => {
        if (alive) applyMotionChoice((cfg as { motionLevel?: string } | null)?.motionLevel);
      })
      .catch(() => undefined);
    const off = EventsOn("motion:changed", (choice: string) => applyMotionChoice(choice));
    return () => {
      alive = false;
      off?.();
    };
  }, []);
}
