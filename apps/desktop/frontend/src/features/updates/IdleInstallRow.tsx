import { setQueryData, useQuery } from "qortex-query-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { SettingRow } from "@/features/settings/ui/SettingRow";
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

  const save = (next: boolean) => {
    setQueryData(KEY, next);
    void SaveInstallUpdatesWhenIdle(next).catch((e) => {
      setQueryData(KEY, on);
      toast.error(String((e as { message?: string })?.message || e || "Couldn't save the setting"));
    });
  };

  return (
    <SettingRow
      title="Install when idle"
      description="Restarts after 30 idle minutes with nothing running."
      control={<Switch checked={on} onCheckedChange={save} aria-label="Install when idle" />}
    />
  );
}
