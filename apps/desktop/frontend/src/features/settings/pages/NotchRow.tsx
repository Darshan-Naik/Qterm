import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/errorMessage";
import { DEFAULT_NOTCH_MODE, type NotchMode } from "@/store/defaults";
import { GetNotchSettings, PreviewNotch, SaveNotchMode } from "../../../../wailsjs/go/main/App";
import { EventsOn } from "../../../../wailsjs/runtime/runtime";
import { PillSelect } from "../ui/PillSelect";
import { SettingRow } from "../ui/SettingRow";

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

  const save = (next: NotchMode) => {
    const before = mode;
    setMode(next);
    void SaveNotchMode(next).catch((e) => {
      setMode(before);
      toast.error(errorMessage(e, "Could not save the notch setting"));
    });
  };

  return (
    <SettingRow
      title="Notch"
      description="Agent alerts and status in the MacBook notch."
      control={
        <div className="flex items-center gap-2">
          {mode !== "off" ? (
            <Button type="button" size="sm" variant="outline" onClick={() => void PreviewNotch().catch(() => undefined)}>
              Preview
            </Button>
          ) : null}
          <PillSelect value={mode} options={MODES} onChange={(v) => save(v as NotchMode)} />
        </div>
      }
    />
  );
}
