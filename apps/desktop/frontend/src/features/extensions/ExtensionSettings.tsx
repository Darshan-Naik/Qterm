import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { PillSelect } from "@/features/settings/ui/PillSelect";
import { SettingRow } from "@/features/settings/ui/SettingRow";
import { CallAppExtension } from "./api";
import type { ExtensionSetting } from "./types";

function NumberSettingInput({
  value,
  onCommit,
}: {
  value: unknown;
  onCommit: (next: number) => void;
}) {
  const [draft, setDraft] = useState(() =>
    value === undefined || value === null ? "" : String(value)
  );

  useEffect(() => {
    setDraft(value === undefined || value === null ? "" : String(value));
  }, [value]);

  const commit = () => {
    const trimmed = draft.trim();
    const n = Number(trimmed);
    if (!trimmed || !Number.isFinite(n)) {
      setDraft(value === undefined || value === null ? "" : String(value));
      return;
    }
    if (n !== value) onCommit(n);
  };

  return (
    <input
      inputMode="decimal"
      className="h-8 w-24 rounded-md border border-border/60 bg-background px-2 text-[12.5px]"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.currentTarget.blur();
        }
      }}
    />
  );
}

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
                <input
                  type="text"
                  className="h-8 w-44 rounded-md border border-border/60 bg-background px-2 text-[12.5px]"
                  value={value === undefined || value === null ? "" : String(value)}
                  onChange={(e) => setTextDebounced(setting.key, e.target.value)}
                />
              }
            />
          );
        })
      )}
    </div>
  );
}
