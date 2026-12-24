import { useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/lib/errorMessage";
import { SetProviderReleaseChannel } from "../../../wailsjs/go/main/App";
import { isRunning } from "./providerUpdateModel";
import { useProviderUpdates } from "./useProviderUpdates";

/**
 * One release channel for every installed agent CLI whose own updater has one
 * to pick; null when none does.
 */
export function useReleaseChannel() {
  const q = useProviderUpdates();
  const [saving, setSaving] = useState(false);
  const providers = (q.data?.providers ?? []).filter((p) => p.installed && p.releaseChannel);
  if (providers.length === 0) return null;
  return {
    // One still on stable means the choice isn't "latest" for all yet.
    channel: providers.every((p) => p.releaseChannel === "latest") ? "latest" : "stable",
    busy: saving || providers.some(isRunning),
    change: async (next: string) => {
      setSaving(true);
      try {
        for (const p of providers) {
          if (p.releaseChannel !== next) await SetProviderReleaseChannel(p.adapterId, next);
        }
        toast.success(`Agent CLIs now follow ${next} releases`);
      } catch (e) {
        toast.error(errorMessage(e, "Couldn't change the release channel"));
      } finally {
        setSaving(false);
      }
    },
  };
}
