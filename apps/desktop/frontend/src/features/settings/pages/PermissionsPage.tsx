import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { useSettingsChanged } from "@/hooks/useSettingsChanged";
import {
  getDictationStatus,
  requestDictationAccess,
  type DictationStatus,
} from "@/features/dictation/api";
import { KEEP_AWAKE_OPTIONS, setKeepAwakeLid, setKeepAwakeMode, useKeepAwake } from "@/features/keep-awake";
import {
  AuthorizeKeepAwakeLid,
  GetComputerUse,
  GetSystemPermissions,
  RequestSystemPermission,
  SaveComputerUse,
} from "../../../../wailsjs/go/main/App";
import { PageTitle } from "../ui/PageTitle";
import { SectionLabel } from "../ui/SectionLabel";
import { SettingCard } from "../ui/SettingCard";
import { SettingRow } from "../ui/SettingRow";
import { PillSelect } from "../ui/PillSelect";

type PermState = "granted" | "denied" | "unset" | "unsupported";
type Snapshot = {
  accessibility: PermState;
  screenRecording: PermState;
  microphone: PermState;
  camera: PermState;
  notifications?: PermState;
  computerUseAvailable: boolean;
  keepAwakeLidClosed: PermState;
};

const REFRESH_MS = 2_000;

const STATE_LABEL: Record<PermState, string> = {
  granted: "Allowed",
  denied: "Not allowed",
  unset: "Not asked yet",
  unsupported: "Not needed here",
};

function StateBadge({ state }: { state: PermState }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-xs tabular-nums",
        state === "granted" ? "text-foreground/80" : "text-muted-foreground",
      )}
    >
      <span
        aria-hidden
        className="h-1.5 w-1.5 rounded-full"
        style={{
          backgroundColor:
            state === "granted"
              ? "var(--color-status-success, #3d9a6a)"
              : state === "denied"
                ? "var(--color-status-waiting, #e08c3a)"
                : "var(--color-status-idle, #6b7c93)",
        }}
      />
      {STATE_LABEL[state]}
    </span>
  );
}

function toPermState(value?: string): PermState {
  if (value === "granted" || value === "denied" || value === "unsupported") return value;
  if (value === "not-asked" || value === "unset" || !value) return "unset";
  return "unsupported";
}

export function PermissionsPage() {
  const [perms, setPerms] = useState<Snapshot | null>(null);
  const [dictation, setDictation] = useState<DictationStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [computerUse, setComputerUse] = useState(false);
  const [busyLid, setBusyLid] = useState(false);
  const [busyDictation, setBusyDictation] = useState(false);
  const keepAwake = useKeepAwake();

  const refresh = useCallback(async () => {
    try {
      const [nextPerms, nextCu, nextDictation] = await Promise.all([
        GetSystemPermissions(),
        GetComputerUse(),
        getDictationStatus().catch(() => null),
      ]);
      setPerms(nextPerms as Snapshot);
      setComputerUse(Boolean(nextCu));
      setDictation(nextDictation);
      setError(null);
    } catch (e) {
      setError(String((e as { message?: string })?.message || e || "Could not read system permissions."));
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [refresh]);
  const onSettingsChanged = useCallback(() => {
    void refresh();
  }, [refresh]);
  useSettingsChanged(onSettingsChanged);

  if (!perms) {
    return (
      <div>
        <PageTitle>Permissions</PageTitle>
        <p className="mb-6 text-sm leading-snug text-muted-foreground">
          What this Mac must allow for each feature.
        </p>
        {error ? (
          <div className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
            <p>{error}</p>
            <Button size="sm" variant="outline" onClick={() => void refresh()}>
              Retry
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Checking system permissions…</p>
        )}
      </div>
    );
  }

  const control = (state: PermState, onAllow: () => void, busy = false) => (
    <div className="flex items-center gap-2">
      <StateBadge state={state} />
      {state === "granted" || state === "unsupported" ? null : (
        <Button size="sm" variant="outline" disabled={busy} onClick={onAllow}>
          {state === "unset" ? "Allow" : "Open Settings"}
        </Button>
      )}
    </div>
  );

  const request = (id: string) => {
    void RequestSystemPermission(id)
      .then((next) => setPerms(next as Snapshot))
      .catch((e) =>
        toast.error(String((e as { message?: string })?.message || e || "Could not request permission"))
      );
  };

  const allowLid = async () => {
    setBusyLid(true);
    try {
      const result = (await AuthorizeKeepAwakeLid()) as { ok: boolean; message?: string };
      if (!result.ok) {
        toast.error("Could not allow it", { description: result.message });
      } else {
        await setKeepAwakeLid(true);
      }
      await refresh();
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not authorize"));
    } finally {
      setBusyLid(false);
    }
  };

  const allowDictation = async () => {
    setBusyDictation(true);
    try {
      const next = await requestDictationAccess();
      setDictation(next);
      await refresh();
    } catch (e) {
      toast.error(
        String((e as { message?: string })?.message || e || "Could not request dictation access"),
      );
    } finally {
      setBusyDictation(false);
    }
  };

  const computerUseReady = perms.accessibility === "granted";

  return (
    <div>
      <PageTitle>Permissions</PageTitle>
      <p className="mb-6 text-sm leading-snug text-muted-foreground">
        What this Mac must allow for each feature.
      </p>

      <SectionLabel>Computer use</SectionLabel>
      <SettingCard>
        <SettingRow
          title="Let agents use other apps on this Mac"
          description={
            !perms.computerUseAvailable
              ? "Not available in this build yet."
              : computerUse && !computerUseReady
                ? "On, but waiting for Accessibility below."
                : "Agents can open apps and click, type, and scroll in them."
          }
          control={
            <Switch
              checked={computerUse}
              disabled={!perms.computerUseAvailable}
              onCheckedChange={(on) => {
                setComputerUse(on);
                void SaveComputerUse(on).catch((e) => {
                  setComputerUse(!on);
                  toast.error(String((e as { message?: string })?.message || e || "Save failed"));
                });
              }}
            />
          }
        />
        <SettingRow
          title="Accessibility"
          description="Required. Lets the agent read and operate other apps' windows."
          control={control(perms.accessibility, () => request("accessibility"))}
        />
        <SettingRow
          title="Screen Recording"
          description="Optional. Lets the agent see windows and attach a screenshot."
          control={control(perms.screenRecording, () => request("screenRecording"))}
        />
      </SettingCard>

      <div className="mt-6">
        <SectionLabel>Microphone and camera</SectionLabel>
        <SettingCard>
          <SettingRow
            title="Microphone"
            description="For dictation, agents' voice input, and pages you allow in the browser."
            control={control(perms.microphone, () => request("microphone"))}
          />
          <SettingRow
            title="Camera"
            description="For pages you allow in the built-in browser."
            control={control(perms.camera, () => request("camera"))}
          />
        </SettingCard>
      </div>

      {perms.notifications && perms.notifications !== "unsupported" ? (
        <div className="mt-6">
          <SectionLabel>Notifications</SectionLabel>
          <SettingCard>
            <SettingRow
              title="Notifications"
              description="Alerts when an agent finishes or needs you."
              control={control(perms.notifications, () => request("notifications"))}
            />
          </SettingCard>
        </div>
      ) : null}

      <div className="mt-6">
        <SectionLabel>Dictation &amp; Speech Recognition</SectionLabel>
        <SettingCard>
          {dictation && !dictation.available ? (
            <SettingRow
              title="Dictation"
              description="Not available in this build."
              control={<StateBadge state="unsupported" />}
            />
          ) : dictation && !dictation.supported ? (
            <SettingRow
              title="Dictation"
              description="Works in the installed app, not in a development build."
              control={<StateBadge state="unsupported" />}
            />
          ) : (
            <>
              <SettingRow
                title="Microphone"
                description="Needed to hear your voice while dictating."
                control={control(
                  toPermState(dictation?.microphone ?? perms.microphone),
                  () => void allowDictation(),
                  busyDictation,
                )}
              />
              <SettingRow
                title="Speech Recognition"
                description={
                  dictation?.onDevice
                    ? "Turns what you say into text, on this Mac."
                    : "Turns what you say into text, using Apple's servers."
                }
                control={control(
                  toPermState(dictation?.speech ?? "not-asked"),
                  () => void allowDictation(),
                  busyDictation,
                )}
              />
            </>
          )}
        </SettingCard>
      </div>

      <div className="mt-6">
        <SectionLabel>Power</SectionLabel>
        <SettingCard>
          <SettingRow
            title="Keep awake"
            description="Stop this Mac from sleeping."
            control={
              <PillSelect
                value={keepAwake.mode}
                onChange={(v) => void setKeepAwakeMode(v as typeof keepAwake.mode)}
                options={KEEP_AWAKE_OPTIONS.map(({ value, label }) => ({ value, label }))}
              />
            }
          />
          <SettingRow
            title="Stay awake with the lid closed"
            description="Lets Keep awake hold with the lid closed. Asks for your admin password once."
            control={control(perms.keepAwakeLidClosed, () => void allowLid(), busyLid)}
          />
        </SettingCard>
      </div>
    </div>
  );
}
