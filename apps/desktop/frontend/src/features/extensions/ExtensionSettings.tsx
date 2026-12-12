import { useEffect, useState } from "react";
import { Switch } from "@/components/ui/switch";
import { PillSelect } from "@/features/settings/ui/PillSelect";
import { SettingRow } from "@/features/settings/ui/SettingRow";
import { CallAppExtension } from "./api";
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
    setValues((prev) => ({ ...prev, [key]: value }));
    try {
      await CallAppExtension(
        extensionId,
        "settings.set",
        JSON.stringify({ key, value }),
      );
    } catch {
      // Keep optimistic value; next reload refreshes from host.
    }
  };

  if (!settings.length) return null;

  return (
    <div className="mt-3 space-y-0 divide-y divide-border/40 rounded-lg border border-border/40">
      {!ready ? (
        <div className="px-4 py-3 text-[12px] text-muted-foreground">Loading settings…</div>
      ) : (
        settings.map((setting) => {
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
                  <input
                    type="number"
                    className="h-8 w-24 rounded-md border border-border/60 bg-background px-2 text-[12.5px]"
                    value={value === undefined || value === null ? "" : String(value)}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      if (!Number.isFinite(n)) return;
                      void setValue(setting.key, n);
                    }}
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
                <input
                  type="text"
                  className="h-8 w-44 rounded-md border border-border/60 bg-background px-2 text-[12.5px]"
                  value={value === undefined || value === null ? "" : String(value)}
                  onChange={(e) => void setValue(setting.key, e.target.value)}
                />
              }
            />
          );
        })
      )}
    </div>
  );
}
