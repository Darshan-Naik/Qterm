import { setQueryData, useQuery } from "qortex-query-react";
import { toast } from "sonner";
import { PillSelect } from "@/features/settings/ui/PillSelect";
import { SettingRow } from "@/features/settings/ui/SettingRow";
import { errorMessage } from "@/lib/errorMessage";
import { GetReleaseChannel, SaveReleaseChannel } from "../../../wailsjs/go/main/App";

const KEY = ["app-release-channel"] as const;

/** Settings › Updates: which of the app's releases to follow. */
export function ReleaseChannelRow({ onChanged }: { onChanged: () => void }) {
  const q = useQuery(KEY, { fetcher: () => GetReleaseChannel(), persist: true, refetchOnSubscribe: "always" });
  const channel = q.data === "pre" ? "pre" : "stable";

  const save = async (next: string) => {
    setQueryData(KEY, next);
    try {
      await SaveReleaseChannel(next);
      onChanged();
    } catch (e) {
      setQueryData(KEY, channel);
      toast.error(errorMessage(e, "Couldn't save the release channel"));
    }
  };

  return (
    <SettingRow
      title="Release channel"
      description="Pre-release includes preview builds."
      control={
        <PillSelect
          value={channel}
          options={[
            { value: "stable", label: "Stable" },
            { value: "pre", label: "Pre-release" },
          ]}
          onChange={(next) => void save(next)}
        />
      }
    />
  );
}
