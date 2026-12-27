import { useState } from "react";
import { ArrowUpCircle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { isRunning, updatable, useProviderUpdates } from "@/features/provider-updates";
import { installAppUpdate } from "./appUpdate";
import { useAppUpdate } from "./appUpdateStore";
import { readyHint, updateButtonLabel } from "./updateCopy";

/**
 * The title bar's Update button: there only while an update is downloaded and
 * one restart away. Checking, downloading and failing all happen out of
 * sight. A click first fetches anything newer than what is waiting, so the
 * button counts that download before it restarts.
 */
export function UpdateButton() {
  const update = useAppUpdate();
  const providers = useProviderUpdates().data?.providers ?? [];
  // Local: a successful install never replies, as the app quits.
  const [installing, setInstalling] = useState(false);
  const label = updateButtonLabel(update, { installing, providersRunning: providers.some(isRunning) });
  if (!update || !label) return null;
  const busy = label !== "Update";

  const onClick = async () => {
    setInstalling(true);
    const problem = await installAppUpdate();
    if (problem === null) return;
    setInstalling(false);
    if (problem) toast.error("Couldn't install the update", { description: problem });
  };

  return (
    <WithTooltip label={readyHint(update.latestVersion, updatable(providers).length)}>
      <Button
        type="button"
        size="sm"
        disabled={busy}
        onClick={() => void onClick()}
        className="h-6 shrink-0 gap-1 px-2 text-[11px] tabular-nums titlebar-no-drag [&_svg]:size-3"
      >
        {busy ? <Loader2 className="animate-spin" /> : <ArrowUpCircle />}
        {label}
      </Button>
    </WithTooltip>
  );
}
