import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { getNotchSettings, previewNotch, saveNotchMode } from "@/features/notch";
import type { NotchMode } from "@/store/defaults";
import { PillSelect } from "../ui/PillSelect";
import { SettingRow } from "../ui/SettingRow";

const MODE_OPTIONS: { value: NotchMode; label: string }[] = [
  { value: "always", label: "Always" },
  { value: "notifications", label: "Notifications" },
  { value: "off", label: "Off" },
];

/** Notch mode with a Preview; only on a Mac with a notched display. */
export function NotchRow() {
  const [state, setState] = useState<{ available: boolean; mode: NotchMode } | null>(null);

  useEffect(() => {
    let alive = true;
    void getNotchSettings()
      .then((s) => {
        if (alive) setState(s);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  if (!state?.available) return null;

  const change = (mode: NotchMode) => {
    const prev = state.mode;
    setState({ ...state, mode });
    void saveNotchMode(mode).catch((e) => {
      setState((cur) => (cur ? { ...cur, mode: prev } : cur));
      toast.error(String((e as { message?: string })?.message || e || "Could not save notch mode"));
    });
  };

  return (
    <SettingRow
      title="Notch"
      description="Agent alerts and status in the MacBook notch."
      control={
        <div className="flex items-center gap-2">
          {state.mode !== "off" ? (
            <Button variant="outline" size="sm" onClick={() => void previewNotch()}>
              Preview
            </Button>
          ) : null}
          <PillSelect value={state.mode} options={MODE_OPTIONS} onChange={(v) => change(v as NotchMode)} />
        </div>
      }
    />
  );
}
