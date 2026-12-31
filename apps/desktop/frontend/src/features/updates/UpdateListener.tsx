import { useEffect } from "react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import {
  announceAppUpdated,
  checkForUpdates,
  followProviderUpdates,
  showPluginRefresh,
  showPluginRefreshFromLaunch,
} from "./appUpdate";

const on = EventsOn as unknown as (event: string, handler: (payload: unknown) => void) => (() => void) | undefined;

/** The app menu's "Check for Updates", and what a launch has to say. */
export function UpdateListener() {
  useEffect(() => {
    const offCheck = on("app:check-updates", () => void checkForUpdates());
    const offPlugins = on("app:plugins-refreshed", showPluginRefresh);
    const offProviders = followProviderUpdates();
    void announceAppUpdated();
    void showPluginRefreshFromLaunch();
    return () => {
      offCheck?.();
      offPlugins?.();
      offProviders();
    };
  }, []);

  return null;
}
