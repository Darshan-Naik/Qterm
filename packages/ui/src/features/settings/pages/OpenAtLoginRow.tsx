import { useCallback, useEffect, useState } from "react";
import { useSettingsChanged } from "@/hooks/useSettingsChanged";
import { GetOpenAtLogin, SetOpenAtLogin } from "../../../../wailsjs/go/main/App";
import { SETTINGS } from "../settingsCatalog";
import { SettingSwitchRow } from "../ui/SettingSwitchRow";

/** The Mac keeps this one, so it is read each time: a change made in System Settings shows here too. */
export function OpenAtLoginRow() {
  const [login, setLogin] = useState<{ supported: boolean; enabled: boolean } | null>(null);

  const refresh = useCallback(() => {
    void GetOpenAtLogin()
      .then((s) => setLogin(s))
      .catch(() => undefined);
  }, []);
  useEffect(refresh, [refresh]);
  useSettingsChanged(refresh);

  if (!login?.supported) return null;
  return (
    <SettingSwitchRow
      setting={SETTINGS.openAtLogin}
      checked={login.enabled}
      onChange={async (on) => setLogin(await SetOpenAtLogin(on))}
    />
  );
}
