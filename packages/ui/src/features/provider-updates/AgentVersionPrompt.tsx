import { useEffect } from "react";
import { toast } from "sonner";
import { readDeviceRecord, writeDeviceJSON } from "@/lib/deviceStore";
import { openSettings } from "@/store/ui";
import { agentsToPrompt, versionPair, type PromptedVersions } from "./outdatedAgents";
import { runProviderUpdate } from "./providerUpdateActions";
import type { ProviderUpdate } from "./types";
import { useProviderUpdates } from "./useProviderUpdates";

// Kept on the device rather than in memory: an update doesn't always get
// there, and a warning back at every launch is a nag about nothing new.
const KEY = "qterm.agentVersionPrompted";
const startedAt = Date.now();
/** For when storage can't be written. */
const said: PromptedVersions = {};

async function update(p: ProviderUpdate) {
  openSettings("updates");
  if (!p.canAutoUpdate) return;
  const after = await runProviderUpdate(p.adapterId);
  if (after?.run.status === "succeeded") toast.success(`${p.displayName} is up to date`);
  else if (after?.run.status === "unchanged") {
    toast(`${p.displayName} is still on ${after.currentVersion ?? p.currentVersion}`, { description: after.run.message });
  } else if (after?.run.status === "failed") {
    toast.error(`Couldn't update ${p.displayName}`, { description: after.run.message });
  }
}

/** Says when an agent's CLI is older than the app needs, with its update a click away. */
export function AgentVersionPrompt() {
  const providers = useProviderUpdates().data?.providers;

  useEffect(() => {
    if (!providers) return;
    const prompted = { ...readDeviceRecord<string>(KEY), ...said };
    for (const p of agentsToPrompt(providers, prompted, startedAt)) {
      prompted[p.adapterId] = said[p.adapterId] = versionPair(p);
      writeDeviceJSON(KEY, prompted);
      toast.warning(`${p.displayName} is out of date`, {
        description: `Version ${p.currentVersion} is installed. Qterm needs ${p.minVersion} or newer.`,
        duration: 20_000,
        action: { label: "Update", onClick: () => void update(p) },
      });
    }
  }, [providers]);

  return null;
}
