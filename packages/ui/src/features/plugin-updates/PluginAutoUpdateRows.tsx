import { setQueryData, useQuery } from "qortex-query-react";
import { SETTINGS } from "@/features/settings/settingsCatalog";
import { trackSettingWrite } from "@/lib/settingsLive";
import { SettingsGroup } from "@/features/settings/ui/SettingsGroup";
import { SettingSwitchRow } from "@/features/settings/ui/SettingSwitchRow";
import { PluginAutoUpdate, SavePluginAutoUpdate } from "../../../wailsjs/go/main/App";
import type { PluginAutoUpdateSettings } from "./types";

const KEY = ["plugin-auto-update"] as const;
const OFF: PluginAutoUpdateSettings = { refreshMarketplaces: false, updatePlugins: false };

/** Settings › Updates: background upkeep for agent plugins. */
export function PluginAutoUpdateRows() {
  const q = useQuery(KEY, {
    fetcher: async () => (await PluginAutoUpdate()) as PluginAutoUpdateSettings,
    persist: true,
    refetchOnSubscribe: "always",
  });
  const settings = q.data ?? OFF;

  const save = async (next: PluginAutoUpdateSettings) => {
    setQueryData(KEY, next);
    try {
      setQueryData(
        KEY,
        (await trackSettingWrite(() => SavePluginAutoUpdate(next))) as PluginAutoUpdateSettings,
      );
    } catch (e) {
      setQueryData(KEY, settings);
      throw e;
    }
  };

  return (
    <SettingsGroup title="Plugins">
      <SettingSwitchRow
        setting={SETTINGS.refreshMarketplaces}
        checked={settings.refreshMarketplaces}
        onChange={(on) => save({ ...settings, refreshMarketplaces: on })}
      />
      <SettingSwitchRow
        setting={SETTINGS.updatePlugins}
        checked={settings.updatePlugins}
        onChange={(on) => save({ ...settings, updatePlugins: on })}
      />
    </SettingsGroup>
  );
}
