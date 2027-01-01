import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useSettingsChanged } from "@/hooks/useSettingsChanged";
import { trackSettingWrite } from "@/lib/settingsLive";
import { errorMessage } from "@/lib/errorMessage";
import { cn } from "@/lib/utils";
import {
  getDictationStatus,
  requestDictationAccess,
  type DictationStatus,
} from "@/features/dictation/api";
import { setKeepAwakeLid } from "@/features/keep-awake";
import {
  AuthorizeKeepAwakeLid,
  GetComputerUse,
  GetSystemPermissions,
  RequestSystemPermission,
  SaveComputerUse,
} from "../../../../wailsjs/go/main/App";
import { SETTINGS } from "../settingsCatalog";
import { SettingsGroup } from "../ui/SettingsGroup";
import { SettingRow } from "../ui/SettingRow";
import { SettingSwitchRow } from "../ui/SettingSwitchRow";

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
        className={cn(
          "size-1.5 rounded-full",
          state === "granted"
            ? "bg-status-success"
            : state === "denied"
              ? "bg-status-waiting"
              : "bg-status-idle",
        )}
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
      setError(errorMessage(e, "Couldn't read system permissions."));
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
      <>
        {error ? (
          <div className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
            <p>{error}</p>
            <Button size="sm" variant="outline" onClick={() => void refresh()}>
              Retry
            </Button>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">Reading what is allowed…</p>
        )}
      </>
    );
  }

  const control = (state: PermState, onAllow: () => void, busy = false, label = state === "unset" ? "Allow" : "Open Settings") => (
    <div className="flex items-center gap-2">
      <StateBadge state={state} />
      {state === "granted" || state === "unsupported" ? null : (
        <Button size="sm" variant="outline" disabled={busy} onClick={onAllow}>
          {label}
        </Button>
      )}
    </div>
  );

  const request = (id: string) => {
    void RequestSystemPermission(id)
      .then((next) => setPerms(next as Snapshot))
      .catch((e) =>
        toast.error(errorMessage(e, "Couldn't request permission"))
      );
  };

  const allowLid = async () => {
    setBusyLid(true);
    try {
      const result = (await AuthorizeKeepAwakeLid()) as { ok: boolean; message?: string };
      if (!result.ok) {
        toast.error("Couldn't allow it", { description: result.message });
      } else {
        await setKeepAwakeLid(true);
      }
      await refresh();
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't authorize"));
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
        errorMessage(e, "Couldn't request dictation access"),
      );
    } finally {
      setBusyDictation(false);
    }
  };

  const computerUseReady = perms.accessibility === "granted";

  return (
    <>
      <SettingsGroup title="Computer use">
        <SettingSwitchRow
          setting={SETTINGS.computerUse}
          description={
            !perms.computerUseAvailable
              ? "Not available in this build."
              : computerUse && !computerUseReady
                ? "On, but waiting for Accessibility below."
                : undefined
          }
          checked={computerUse}
          disabled={!perms.computerUseAvailable}
          onChange={async (on) => {
            setComputerUse(on);
            try {
              await trackSettingWrite(() => SaveComputerUse(on));
            } catch (e) {
              setComputerUse(!on);
              throw e;
            }
          }}
        />
        <SettingRow
          setting={SETTINGS.accessibility}
          control={control(perms.accessibility, () => request("accessibility"), false, "Allow")}
        />
        <SettingRow
          setting={SETTINGS.screenRecording}
          control={control(perms.screenRecording, () => request("screenRecording"), false, "Allow")}
        />
      </SettingsGroup>

      <SettingsGroup title="Microphone and camera">
        <SettingRow
          setting={SETTINGS.microphone}
          control={control(perms.microphone, () => request("microphone"))}
        />
        <SettingRow setting={SETTINGS.camera} control={control(perms.camera, () => request("camera"))} />
      </SettingsGroup>

      {perms.notifications && perms.notifications !== "unsupported" ? (
        <SettingsGroup title="Notifications">
          <SettingRow
            setting={SETTINGS.notifications}
            control={control(perms.notifications, () => request("notifications"))}
          />
        </SettingsGroup>
      ) : null}

      {dictation?.available ? (
        <SettingsGroup title="Dictation">
          {dictation.supported ? (
            <SettingRow
              setting={SETTINGS.speechRecognition}
              description={
                dictation.onDevice
                  ? "Turns what you say into text, on this Mac."
                  : "Turns what you say into text, using Apple's servers."
              }
              control={control(toPermState(dictation.speech), () => void allowDictation(), busyDictation)}
            />
          ) : (
            <SettingRow
              setting={SETTINGS.speechRecognition}
              description="Works in the installed app, not in a development build."
            />
          )}
        </SettingsGroup>
      ) : null}

      <SettingsGroup title="Power">
        <SettingRow
          setting={SETTINGS.keepAwakeLid}
          control={control(perms.keepAwakeLidClosed, () => void allowLid(), busyLid)}
        />
      </SettingsGroup>
    </>
  );
}
