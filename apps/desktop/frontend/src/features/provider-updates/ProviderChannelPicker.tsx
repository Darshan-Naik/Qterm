import { useState } from "react";
import { PillSelect } from "@/features/settings/ui/PillSelect";
import { CHANNEL_OPTIONS, isRunning } from "./providerUpdateModel";
import { setProviderChannel } from "./providerUpdateActions";
import { useProviderUpdate } from "./useProviderUpdates";

/** The release channel a provider's own updater follows, when it has one. */
export function ProviderChannelPicker({
  adapterId,
  label = "Release channel",
}: {
  adapterId: string;
  label?: string;
}) {
  const provider = useProviderUpdate(adapterId);
  const [saving, setSaving] = useState(false);
  if (!provider?.installed || !provider.releaseChannel) return null;
  return (
    <div className="flex items-center gap-2.5">
      <span className="text-[11.5px] text-muted-foreground">{label}</span>
      <PillSelect
        controlSize="sm"
        value={provider.releaseChannel}
        options={CHANNEL_OPTIONS}
        onChange={(next) => {
          if (saving || isRunning(provider) || next === provider.releaseChannel)
            return;
          setSaving(true);
          void setProviderChannel(provider, next).finally(() =>
            setSaving(false),
          );
        }}
      />
    </div>
  );
}
