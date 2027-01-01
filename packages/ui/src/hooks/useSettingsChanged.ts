import { useEffect } from "react";
import { subscribeSettingsRefresh } from "@/lib/settingsLive";

/** Reads a setting again when this window's coalesced settings listener catches up. */
export function useSettingsChanged(refresh: () => void) {
  useEffect(() => subscribeSettingsRefresh(refresh), [refresh]);
}
