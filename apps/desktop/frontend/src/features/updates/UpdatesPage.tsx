import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PageTitle } from "@/features/settings/ui/PageTitle";
import { SectionLabel } from "@/features/settings/ui/SectionLabel";
import { SettingCard } from "@/features/settings/ui/SettingCard";
import { SettingRow } from "@/features/settings/ui/SettingRow";
import { PillSelect } from "@/features/settings/ui/PillSelect";
import { PluginAutoUpdateRows } from "@/features/plugin-updates";
import { ProviderUpdatesSection } from "@/features/provider-updates";
import { useUI } from "@/store/ui";
import {
  fetchAppUpdate,
  restartToUpdate,
  skipAppUpdate,
  startAppUpdateDownload,
  type AppUpdateStatus,
} from "./checkAppUpdate";
import { IdleInstallRow } from "./IdleInstallRow";
import { BrowserOpenURL } from "../../../wailsjs/runtime/runtime";
import { GetReleaseChannel, SaveReleaseChannel } from "../../../wailsjs/go/main/App";

function statusHint(status: AppUpdateStatus | null, error: string | null): string {
  if (error) return error;
  if (!status) return "Check for a newer Qterm build.";
  if (status.available && status.skipped) {
    return `You skipped ${status.latestVersion}. Restart to update anytime, or turn reminders back on.`;
  }
  if (status.available && status.state === "ready") {
    return `Qterm ${status.latestVersion} is ready. Restart to install.`;
  }
  if (status.available) {
    return `Qterm ${status.latestVersion} is available.`;
  }
  if (status.latestVersion) {
    return `Qterm ${status.currentVersion} is the latest release.`;
  }
  return "No release was found yet.";
}

export function UpdatesPage() {
  const live = useUI((s) => s.appUpdate);
  const [status, setStatus] = useState<AppUpdateStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [channel, setChannel] = useState<"stable" | "pre">("stable");

  const refresh = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      setStatus(await fetchAppUpdate());
    } catch (e: unknown) {
      const err = e as { message?: string };
      setError(String(err?.message || e || "Could not check for updates"));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    void GetReleaseChannel()
      .then((ch) => setChannel(ch === "pre" ? "pre" : "stable"))
      .catch(() => setChannel("stable"));
  }, [refresh]);

  const shown = live ?? status;

  const skip = async () => {
    if (!shown?.latestVersion) return;
    try {
      await skipAppUpdate(shown.latestVersion);
      toast.message(`OK. The sidebar button is hidden for Qterm ${shown.latestVersion}.`);
      await refresh();
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not update preference"));
    }
  };

  const remind = async () => {
    try {
      await skipAppUpdate("");
      toast.message("You'll be reminded when this update is available.");
      await refresh();
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not update preference"));
    }
  };

  const latestLabel = shown?.latestVersion ? shown.latestVersion : busy ? "Checking" : "Unknown";

  return (
    <div>
      <PageTitle>Updates</PageTitle>
      <SectionLabel>Qterm</SectionLabel>
      <SettingCard>
        <SettingRow
          title="Current version"
          description="The version running in this window."
          control={
            <span className="text-[12.5px] text-muted-foreground">
              {shown?.currentVersion || (busy ? "…" : "Unknown")}
            </span>
          }
        />
        <SettingRow
          title="Release channel"
          description="Stable stays on published releases. Pre-release includes preview builds."
          control={
            <PillSelect
              value={channel}
              options={[
                { value: "stable", label: "Stable" },
                { value: "pre", label: "Pre-release" },
              ]}
              onChange={async (v) => {
                const prev = channel;
                const next = v === "pre" ? "pre" : "stable";
                setChannel(next);
                try {
                  await SaveReleaseChannel(next);
                  await refresh();
                } catch (e) {
                  setChannel(prev);
                  toast.error(
                    String((e as { message?: string })?.message || e || "Could not save release channel")
                  );
                }
              }}
            />
          }
        />
        <IdleInstallRow />
        <SettingRow
          title="Latest release"
          description={statusHint(shown, error)}
          control={<span className="text-[12.5px] text-muted-foreground">{latestLabel}</span>}
        />
      </SettingCard>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button variant="secondary" disabled={busy} onClick={() => void refresh()}>
          {busy ? "Checking…" : "Check now"}
        </Button>
        {shown?.available ? (
          <Button
            onClick={() => {
              if (shown.state === "ready") {
                void restartToUpdate();
                return;
              }
              void startAppUpdateDownload();
            }}
          >
            {shown.state === "ready" ? "Restart to update" : "Update"}
          </Button>
        ) : null}
        {shown?.releaseUrl ? (
          <Button variant="ghost" onClick={() => BrowserOpenURL(shown.releaseUrl)}>
            View changelog
          </Button>
        ) : null}
        {shown?.available && !shown.skipped ? (
          <Button variant="ghost" onClick={() => void skip()}>
            Remind me later
          </Button>
        ) : null}
        {shown?.available && shown.skipped ? (
          <Button variant="ghost" onClick={() => void remind()}>
            Remind me
          </Button>
        ) : null}
      </div>

      <ProviderUpdatesSection />
      <PluginAutoUpdateRows />
    </div>
  );
}
