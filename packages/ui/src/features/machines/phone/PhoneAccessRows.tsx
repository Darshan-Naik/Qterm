import { useState } from "react";
import { AnimatePresence } from "motion/react";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Switch } from "@/components/ui/switch";
import { inMacApp } from "@/engine/link";
import { useKeepAwake } from "@/features/keep-awake";
import { SETTINGS } from "@/features/settings/settingsCatalog";
import { SettingRow } from "@/features/settings/ui/SettingRow";
import { confirm } from "@/lib/confirm";
import { errorMessage } from "@/lib/errorMessage";
import { uiStore } from "@/store/ui";
import { SavePhoneAccess } from "../../../../wailsjs/go/main/App";
import { BrowserOpenURL } from "../../../../wailsjs/runtime/runtime";
import { MachineRow } from "../MachineRow";
import { AddPhoneDialog } from "./AddPhoneDialog";
import { PhoneDeviceRow } from "./PhoneDeviceRow";
import { phoneNeed } from "./phoneWords";
import { usePhoneAccess } from "./usePhoneAccess";

/**
 * Using this Qterm from a phone. Who gets in is for this Mac alone to say, in the
 * app's own window: elsewhere this only shows who was let in.
 */
export function PhoneAccessRows() {
  const { status, read } = usePhoneAccess();
  const awake = useKeepAwake();
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const mine = inMacApp();
  if (!status || (!mine && !status.wanted)) return null;

  const { state, wanted } = status;
  const devices = status.devices ?? [];
  const turning = busy || state === "turning-on";
  const need = turning ? null : phoneNeed(state);

  const save = async (on: boolean) => {
    setBusy(true);
    try {
      await SavePhoneAccess(on);
    } catch (e) {
      // Why it couldn't be turned on stays in the row.
      if (!on) toast.error(errorMessage(e, "Could not turn it off"));
    } finally {
      await read();
      setBusy(false);
    }
  };
  const turnOn = async () => {
    const sure = await confirm({
      title: "Use this Qterm from your phone?",
      description:
        "A device you let in can do everything you can here: run commands, read and change your files, and approve what agents ask. Let in only devices that are yours and that lock.",
      confirmLabel: "Turn on",
      careful: true,
    });
    if (sure) await save(true);
  };
  const goOn = () => {
    if (need?.url) BrowserOpenURL(need.url);
    else void (wanted ? save(true) : read());
  };

  return (
    <>
      <SettingRow
        setting={SETTINGS.useOnPhone}
        description={
          !mine ? (
            "Turned on and off in Qterm on the Mac itself."
          ) : turning && !wanted ? (
            "Turning on…"
          ) : status.why ? (
            <span className="select-text text-destructive">{status.why}</span>
          ) : (
            need?.hint
          )
        }
        control={
          mine ? (
            <>
              {need ? (
                <Button size="sm" variant="outline" onClick={goOn}>
                  {need.action}
                </Button>
              ) : null}
              {wanted || !need ? (
                <Switch
                  checked={wanted || turning}
                  disabled={busy}
                  onCheckedChange={(on) => void (on ? turnOn() : save(false))}
                  aria-label={SETTINGS.useOnPhone.label}
                />
              ) : null}
            </>
          ) : null
        }
      />
      {state === "on" && mine ? (
        <MachineRow
          name="Your devices"
          hint={<span className="select-text break-all">{status.address}</span>}
          control={
            <>
              <IconButton
                size="md"
                label="Copy address"
                onClick={() =>
                  void navigator.clipboard.writeText(status.address).then(
                    () => toast.success("Address copied"),
                    () => toast.error("Couldn't copy the address"),
                  )
                }
              >
                <Copy />
              </IconButton>
              <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
                Add a device
              </Button>
            </>
          }
        />
      ) : null}
      {wanted ? devices.map((d) => <PhoneDeviceRow key={d.id} device={d} canRemove={mine} />) : null}
      {wanted && mine && awake.mode !== "always" ? (
        <MachineRow
          name={awake.mode === "off" ? "This Mac may sleep" : "This Mac may sleep when no agent works"}
          hint="Asleep, it can't be reached from your phone."
          control={
            <Button size="sm" variant="ghost" onClick={() => uiStore.set({ settingsPage: SETTINGS.keepAwake.page })}>
              Keep awake settings
            </Button>
          }
        />
      ) : null}
      <AnimatePresence>{adding && state === "on" ? <AddPhoneDialog devices={devices} onClose={() => setAdding(false)} /> : null}</AnimatePresence>
    </>
  );
}
