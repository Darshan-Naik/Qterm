import { useEffect } from "react";
import { GetConfig } from "../../wailsjs/go/main/App";
import { EventsOn } from "../../wailsjs/runtime/runtime";
import { applyMotionLevel } from "@/lib/motion";

/** Keep this window's `html[data-motion]` on the saved motion level. */
export function useMotionSync() {
  useEffect(() => {
    let alive = true;
    void GetConfig()
      .then((cfg) => {
        if (alive) applyMotionLevel((cfg as { motionLevel?: string } | null)?.motionLevel);
      })
      .catch(() => undefined);
    const off = EventsOn("motion:changed", (level: string) => applyMotionLevel(level));
    return () => {
      alive = false;
      off?.();
    };
  }, []);
}
