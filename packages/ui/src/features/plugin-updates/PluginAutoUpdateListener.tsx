import { useEffect } from "react";
import { invalidateQuery } from "qortex-query-react";
import { toast } from "sonner";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { autoUpdatedMessage } from "./pluginUpdateModel";
import { pluginUpdatesKey } from "./usePluginUpdates";
import type { PluginsAutoUpdated } from "./types";

/** Says when a background pass updated plugins, and drops their stale checks. */
export function PluginAutoUpdateListener() {
  useEffect(() => {
    const off = (EventsOn as any)("agent-tools:auto-updated", (results: PluginsAutoUpdated[] | null) => {
      for (const r of results ?? []) {
        invalidateQuery(pluginUpdatesKey(r.adapterId));
        toast.success(autoUpdatedMessage(r));
      }
    });
    return () => {
      if (typeof off === "function") off();
    };
  }, []);
  return null;
}
