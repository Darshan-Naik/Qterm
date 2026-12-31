import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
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

  useEffect(() => {
    let alive = true;
    const refresh = () =>
      void GetNotchSettings()
        .then((s) => {
          if (!alive) return;
          setAvailable(s.available);
          setMode(s.mode as NotchMode);
        })
        .catch(() => undefined);
    refresh();
    const offs = [EventsOn("notch:changed", refresh), EventsOn("settings:changed", refresh)];
    return () => {
      alive = false;
      offs.forEach((off) => off?.());
    };
  }, []);

  if (!available) return null;

  const save = async (next: NotchMode) => {
    setMode(next);
    try {
      await SaveNotchMode(next);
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
