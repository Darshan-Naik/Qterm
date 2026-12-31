import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useSettingsChanged } from "@/hooks/useSettingsChanged";
import { trackSettingWrite } from "@/lib/settingsLive";
import { DEFAULT_NOTCH_MODE, type NotchMode } from "@/store/defaults";
import { GetNotchSettings, PreviewNotch, SaveNotchMode } from "../../../../wailsjs/go/main/App";
import { EventsOn } from "../../../../wailsjs/runtime/runtime";
import { SETTINGS } from "../settingsCatalog";
import { SettingRow } from "../ui/SettingRow";
import { SettingSegmented } from "../ui/SettingSegmented";

const MODES: { value: NotchMode; label: string }[] = [
  { value: "always", label: "Always" },
  { value: "notifications", label: "Notifications" },
  { value: "off", label: "Off" },
];

/** The notch setting, there only while a screen with a notch is connected. */
export function NotchRow() {
  const [available, setAvailable] = useState(false);
  const [mode, setMode] = useState<NotchMode>(DEFAULT_NOTCH_MODE);

  const refresh = useCallback(() => {
    void GetNotchSettings()
      .then((s) => {
        setAvailable(s.available);
        setMode(s.mode as NotchMode);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    refresh();
    const off = EventsOn("notch:changed", refresh);
    return () => off?.();
  }, [refresh]);
  useSettingsChanged(refresh);

  if (!available) return null;

  const save = async (next: NotchMode) => {
    setMode(next);
    try {
      await trackSettingWrite(() => SaveNotchMode(next));
    } catch (e) {
      setMode(mode);
      throw e;
    }
  };

  return (
    <SettingRow
      setting={SETTINGS.notch}
      control={
        <>
          {mode !== "off" ? (
            <Button type="button" size="sm" variant="outline" onClick={() => void PreviewNotch().catch(() => undefined)}>
              Preview
            </Button>
          ) : null}
          <SettingSegmented setting={SETTINGS.notch} value={mode} options={MODES} onChange={save} />
        </>
      }
    />
  );
}
