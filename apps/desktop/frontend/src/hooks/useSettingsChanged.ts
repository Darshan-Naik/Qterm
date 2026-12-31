import { useEffect } from "react";
import { EventsOn } from "../../wailsjs/runtime/runtime";

/** Reads a setting again when something other than this page changed one: an agent, say. */
export function useSettingsChanged(refresh: () => void) {
  useEffect(() => {
    const off = EventsOn("settings:changed", refresh);
    return () => off?.();
  }, [refresh]);
}
