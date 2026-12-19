import { setQueryData, useQuery } from "qortex-query-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { SectionLabel } from "@/features/settings/ui/SectionLabel";
import { SettingCard } from "@/features/settings/ui/SettingCard";
import { SettingRow } from "@/features/settings/ui/SettingRow";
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

  const save = (next: PluginAutoUpdateSettings) => {
    setQueryData(KEY, next);
    void SavePluginAutoUpdate(next)
      .then((saved) => setQueryData(KEY, saved as PluginAutoUpdateSettings))
      .catch((e) => {
        setQueryData(KEY, settings);
        toast.error(String((e as { message?: string })?.message || e || "Couldn't save the setting"));
      });
  };

  return (
    <div className="mt-6">
      <SectionLabel>Plugins</SectionLabel>
      <SettingCard>
        <SettingRow
          title="Refresh marketplaces automatically"
          description="Keeps each agent's plugin catalogs current."
          control={
            <Switch
              checked={settings.refreshMarketplaces}
              onCheckedChange={(on) => save({ ...settings, refreshMarketplaces: on })}
              aria-label="Refresh marketplaces automatically"
            />
          }
        />
        <SettingRow
          title="Update plugins automatically"
          description="New sessions get the update; running ones keep theirs."
          control={
            <Switch
              checked={settings.updatePlugins}
              onCheckedChange={(on) => save({ ...settings, updatePlugins: on })}
              aria-label="Update plugins automatically"
            />
          }
        />
      </SettingCard>
    </div>
  );
}
