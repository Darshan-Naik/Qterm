import { setQueryData, useQuery } from "qortex-query-react";
import { SETTINGS } from "@/features/settings/settingsCatalog";
import { trackSettingWrite } from "@/lib/settingsLive";
import { SettingSwitchRow } from "@/features/settings/ui/SettingSwitchRow";
import { InstallUpdatesWhenIdle, SaveInstallUpdatesWhenIdle } from "../../../wailsjs/go/main/App";

const KEY = ["install-updates-when-idle"] as const;

/** Settings › Updates: let the app restart into a downloaded update by itself. */
export function IdleInstallRow() {
  const q = useQuery(KEY, {
    fetcher: () => InstallUpdatesWhenIdle(),
    persist: true,
    refetchOnSubscribe: "always",
  });
  const on = q.data ?? true;

  const save = async (next: boolean) => {
    setQueryData(KEY, next);
    try {
      await trackSettingWrite(() => SaveInstallUpdatesWhenIdle(next));
    } catch (e) {
      setQueryData(KEY, on);
      throw e;
    }
  };

  return <SettingSwitchRow setting={SETTINGS.installWhenIdle} checked={on} onChange={save} />;
}
