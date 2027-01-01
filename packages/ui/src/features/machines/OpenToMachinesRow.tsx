import { useCallback, useEffect, useState } from "react";
import { SETTINGS } from "@/features/settings/settingsCatalog";
import { SettingSwitchRow } from "@/features/settings/ui/SettingSwitchRow";
import { useSettingsChanged } from "@/hooks/useSettingsChanged";
import { OpenToMachines, SaveOpenToMachines } from "../../../wailsjs/go/main/App";

export function OpenToMachinesRow() {
  const [on, setOn] = useState(true);
  const read = useCallback(() => void OpenToMachines().then(setOn).catch(() => undefined), []);
  useEffect(read, [read]);
  useSettingsChanged(read);
  return (
    <SettingSwitchRow
      setting={SETTINGS.openToMachines}
      checked={on}
      onChange={async (next) => {
        await SaveOpenToMachines(next);
        setOn(next);
      }}
    />
  );
}
