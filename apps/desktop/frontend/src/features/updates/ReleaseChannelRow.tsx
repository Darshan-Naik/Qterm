import { setQueryData, useQuery } from "qortex-query-react";
import { SETTINGS } from "@/features/settings/settingsCatalog";
import { trackSettingWrite } from "@/lib/settingsLive";
import { SettingRow } from "@/features/settings/ui/SettingRow";
import { SettingSegmented } from "@/features/settings/ui/SettingSegmented";
import { GetReleaseChannel, SaveReleaseChannel } from "../../../wailsjs/go/main/App";

const KEY = ["app-release-channel"] as const;

const CHANNELS = [
  { value: "stable", label: "Stable" },
  { value: "pre", label: "Pre-release" },
] as const;
type Channel = (typeof CHANNELS)[number]["value"];

/** Settings › Updates: which of the app's releases to follow. */
export function ReleaseChannelRow({ onChanged }: { onChanged: () => void }) {
  const q = useQuery(KEY, { fetcher: () => GetReleaseChannel(), persist: true, refetchOnSubscribe: "always" });
  const channel: Channel = q.data === "pre" ? "pre" : "stable";

  const save = async (next: Channel) => {
    setQueryData(KEY, next);
    try {
      await trackSettingWrite(() => SaveReleaseChannel(next));
      onChanged();
    } catch (e) {
      setQueryData(KEY, channel);
      throw e;
    }
  };

  return (
    <SettingRow
      setting={SETTINGS.releaseChannel}
      control={
        <SettingSegmented setting={SETTINGS.releaseChannel} value={channel} options={CHANNELS} onChange={save} />
      }
    />
  );
}
