import { useState } from "react";
import { isRunning } from "./providerUpdateModel";
import { setProviderChannel } from "./providerUpdateActions";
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
        for (const p of providers) if (p.releaseChannel !== next) await setProviderChannel(p, next);
      } finally {
        setSaving(false);
      }
    },
  };
}
