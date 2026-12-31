import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { SectionLabel } from "@/features/settings/ui/SectionLabel";
import { SettingCard } from "@/features/settings/ui/SettingCard";
import { SettingRow } from "@/features/settings/ui/SettingRow";
import { openSettings } from "@/store/ui";
import { ProviderUpdateRow } from "./ProviderUpdateRow";
import { isRunning, sortProviders, updatable } from "./providerUpdateModel";
import {
  checkProviders,
  runAllProviderUpdates,
  saveProviderUpdateSettings,
} from "./providerUpdateActions";
import { useProviderUpdates } from "./useProviderUpdates";

/** Settings › Updates: every agent CLI's version, its update, and the switches. */
export function ProviderUpdatesSection() {
  const q = useProviderUpdates();
  const providers = useMemo(
    () =>
      // The rest of the catalog is a list to install from, not to update.
      sortProviders((q.data?.providers ?? []).filter((p) => p.installed || isRunning(p))),
    [q.data?.providers],
  );
  const settings = q.data?.settings ?? {
    checkProviders: true,
    autoUpdateProviders: false,
  };
  const ready = updatable(providers);
  const anyChecking = providers.some((p) => p.checking);
  const anyRunning = providers.some(isRunning);
  const [checking, setChecking] = useState(false);
  const [updating, setUpdating] = useState(false);

  // Open on the last answer, and check once behind it when nothing has been checked yet.
  const lazyChecked = useRef(false);
  useEffect(() => {
    if (lazyChecked.current || providers.length === 0) return;
    if (providers.some((p) => !p.checkedAt)) {
      lazyChecked.current = true;
      void checkProviders("", false);
    }
  }, [providers]);

  const busyChecking = checking || anyChecking;
  const busyUpdating = updating || anyRunning;

  return (
    <div className="mt-6">
      <div className="flex items-start justify-between gap-3">
        <SectionLabel>Providers</SectionLabel>
        <div className="-mt-1.5 flex items-center gap-1.5">
          {ready.length > 0 ? (
            <Button
              size="sm"
              className="h-7 gap-1.5 text-xs"
              disabled={busyUpdating}
              onClick={() => {
                setUpdating(true);
                void runAllProviderUpdates().finally(() => setUpdating(false));
              }}
            >
              {busyUpdating ? (
                <Loader2 className="size-3 animate-spin" />
              ) : (
                <Download className="size-3" />
              )}
              {busyUpdating ? "Updating…" : `Update all (${ready.length})`}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            className="h-7 gap-1.5 text-xs text-muted-foreground"
            disabled={busyChecking}
            onClick={() => {
              setChecking(true);
              void checkProviders("", true).finally(() => setChecking(false));
            }}
          >
            <RefreshCw
              className={busyChecking ? "size-3 animate-spin" : "size-3"}
            />
            {busyChecking ? "Checking…" : "Check"}
          </Button>
        </div>
      </div>
      <SettingCard>
        {providers.length === 0 ? (
          <div className="flex items-center justify-between gap-3 px-4 py-4 text-xs text-muted-foreground">
            {q.data ? "No agent CLIs installed yet." : "Looking for agents…"}
            {q.data ? (
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => openSettings("agent")}>
                Browse providers
              </Button>
            ) : null}
          </div>
        ) : (
          providers.map((p) => (
            <ProviderUpdateRow key={p.adapterId} provider={p} />
          ))
        )}
      </SettingCard>

      <div className="mt-3">
        <SettingCard>
          <SettingRow
            title="Check for provider updates"
            description="Looks for newer agent CLI releases every few hours."
            control={
              <Switch
                checked={settings.checkProviders}
                onCheckedChange={(on) =>
                  void saveProviderUpdateSettings({
                    checkProviders: on,
                    autoUpdateProviders: on && settings.autoUpdateProviders,
                  })
                }
                aria-label="Check for provider updates"
              />
            }
          />
          <SettingRow
            title="Update providers in the background"
            description="Runs while no agent is working, a day after a release."
            control={
              <Switch
                checked={
                  settings.checkProviders && settings.autoUpdateProviders
                }
                disabled={!settings.checkProviders}
                onCheckedChange={(on) =>
                  void saveProviderUpdateSettings({
                    checkProviders: settings.checkProviders,
                    autoUpdateProviders: on,
                  })
                }
                aria-label="Update providers in the background"
              />
            }
          />
        </SettingCard>
      </div>
    </div>
  );
}
