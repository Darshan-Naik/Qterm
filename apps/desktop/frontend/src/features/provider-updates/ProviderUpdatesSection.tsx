import { useEffect, useMemo, useRef } from "react";
import { Button } from "@/components/ui/button";
import { SETTINGS } from "@/features/settings/settingsCatalog";
import { SettingsGroup } from "@/features/settings/ui/SettingsGroup";
import { SettingSwitchRow } from "@/features/settings/ui/SettingSwitchRow";
import { openSettings } from "@/store/ui";
import { checkProviders, saveProviderUpdateSettings } from "./providerUpdateActions";
import { isRunning, sortProviders } from "./providerUpdateModel";
import { ProviderUpdateRow } from "./ProviderUpdateRow";
import { useProviderUpdates } from "./useProviderUpdates";

const DEFAULTS = { checkProviders: true, autoUpdateProviders: false };

/** Settings › Updates: every agent CLI's version, its update, and the switches. */
export function ProviderUpdatesSection() {
  const q = useProviderUpdates();
  const providers = useMemo(
    () =>
      // The rest of the catalog is a list to install from, not to update.
      sortProviders((q.data?.providers ?? []).filter((p) => p.installed || isRunning(p))),
    [q.data?.providers],
  );
  const { checkProviders: checks, autoUpdateProviders } = q.data?.settings ?? DEFAULTS;

  // Open on the last answer, and check once behind it when nothing has been checked yet.
  const lazyChecked = useRef(false);
  useEffect(() => {
    if (lazyChecked.current || !providers.some((p) => !p.checkedAt)) return;
    lazyChecked.current = true;
    void checkProviders("", false);
  }, [providers]);

  return (
    <>
      <SettingsGroup
        title="Providers"
        action={<span className="text-meta text-muted-foreground">Running sessions pick up updates when they next start.</span>}
      >
        {providers.length > 0 ? (
          providers.map((p) => <ProviderUpdateRow key={p.adapterId} provider={p} />)
        ) : (
          <div className="flex items-center justify-between gap-3 px-5 py-4 text-xs text-muted-foreground">
            {q.data ? "No agent CLIs installed yet." : "Looking for agents…"}
            {q.data ? (
              <Button size="sm" variant="outline" onClick={() => openSettings("agent")}>
                Browse providers
              </Button>
            ) : null}
          </div>
        )}
      </SettingsGroup>

      <SettingsGroup title="Provider updates">
        <SettingSwitchRow
          setting={SETTINGS.checkProviders}
          checked={checks}
          onChange={(on) =>
            saveProviderUpdateSettings({ checkProviders: on, autoUpdateProviders: on && autoUpdateProviders })
          }
        />
        <SettingSwitchRow
          setting={SETTINGS.autoUpdateProviders}
          checked={checks && autoUpdateProviders}
          disabled={!checks}
          onChange={(on) => saveProviderUpdateSettings({ checkProviders: checks, autoUpdateProviders: on })}
        />
      </SettingsGroup>
    </>
  );
}
