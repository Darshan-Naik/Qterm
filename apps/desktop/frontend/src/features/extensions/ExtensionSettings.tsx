import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { PillSelect } from "@/features/settings/ui/PillSelect";
import { SettingRow } from "@/features/settings/ui/SettingRow";
import { CallAppExtension } from "./api";
import { NumberSettingInput } from "./NumberSettingInput";
import type { ExtensionSetting } from "./types";

export function ExtensionSettings({
  extensionId,
  settings,
}: {
  extensionId: string;
  settings: ExtensionSetting[];
}) {
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [ready, setReady] = useState(false);
  const timersRef = useRef<Map<string, number>>(new Map());
  const valuesRef = useRef(values);
  valuesRef.current = values;

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const id of timers.values()) window.clearTimeout(id);
      timers.clear();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await CallAppExtension(extensionId, "settings.all", "{}");
        if (cancelled) return;
        if (res?.ok && res.result && typeof res.result === "object") {
          setValues(res.result as Record<string, unknown>);
        } else {
          const defaults: Record<string, unknown> = {};
          for (const s of settings) {
            if (s.default !== undefined) defaults[s.key] = s.default;
          }
          setValues(defaults);
        }
      } catch {
        if (!cancelled) setValues({});
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [extensionId, settings]);

  const setValue = async (key: string, value: unknown) => {
    const previous = valuesRef.current[key];
    setValues((prev) => ({ ...prev, [key]: value }));
    try {
      const res = await CallAppExtension(
        extensionId,
        "settings.set",
        JSON.stringify({ key, value }),
      );
      if (res && res.ok === false) {
        setValues((prev) => ({ ...prev, [key]: previous }));
        toast.error(res.error || "Could not save extension setting");
      }
    } catch (e) {
      setValues((prev) => ({ ...prev, [key]: previous }));
      toast.error(String((e as { message?: string })?.message || e || "Could not save setting"));
    }
  };

  const setTextDebounced = (key: string, value: string) => {
    const previous = valuesRef.current[key];
    setValues((prev) => ({ ...prev, [key]: value }));
    const existing = timersRef.current.get(key);
    if (existing) window.clearTimeout(existing);
    const id = window.setTimeout(() => {
      timersRef.current.delete(key);
      void CallAppExtension(extensionId, "settings.set", JSON.stringify({ key, value }))
        .then((res) => {
          if (res && res.ok === false) {
            setValues((prev) => ({ ...prev, [key]: previous }));
            toast.error(res.error || "Could not save extension setting");
          }
        })
        .catch((e) => {
          setValues((prev) => ({ ...prev, [key]: previous }));
          toast.error(String((e as { message?: string })?.message || e || "Could not save setting"));
        });
    }, 300);
    timersRef.current.set(key, id);
  };

  // Read in a blink: nothing, rather than a word that flashes past.
  if (!ready || !settings.length) return null;

  return (
    <div className="shrink-0 divide-y divide-border/40 overflow-hidden rounded-lg border border-border/60 bg-card/40">
      {settings.map((setting) => {
        const value = values[setting.key] ?? setting.default;
        if (setting.type === "boolean") {
          return (
            <SettingRow
              key={setting.key}
              title={setting.title}
              description={setting.description}
              control={
                <Switch
                  checked={Boolean(value)}
                  onCheckedChange={(on) => void setValue(setting.key, on)}
                />
              }
            />
          );
        }
        if (setting.type === "select") {
          const options = (setting.options || []).map((o) => ({
            value: o.value,
            label: o.label,
          }));
          return (
            <SettingRow
              key={setting.key}
              title={setting.title}
              description={setting.description}
              control={
                <PillSelect
                  className="min-w-[8rem]"
                  value={String(value ?? "")}
                  onChange={(next) => void setValue(setting.key, next)}
                  options={options}
                />
              }
            />
          );
        }
        if (setting.type === "number") {
          return (
            <SettingRow
              key={setting.key}
              title={setting.title}
              description={setting.description}
              control={
                <NumberSettingInput
                  value={value}
                  onCommit={(n) => void setValue(setting.key, n)}
                />
              }
            />
          );
        }
        return (
          <SettingRow
            key={setting.key}
            title={setting.title}
            description={setting.description}
            control={
              <Input
                className="w-44"
                value={value === undefined || value === null ? "" : String(value)}
                onChange={(e) => setTextDebounced(setting.key, e.target.value)}
              />
            }
          />
        );
      })}
    </div>
  );
}
