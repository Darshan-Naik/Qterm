import { setQueryData } from "qortex-query-react";
import { toast } from "sonner";
import { trackSettingWrite } from "@/lib/settingsLive";
import { errorMessage as errorText } from "@/lib/errorMessage";
import {
  CheckProviderUpdates,
  RunAllProviderUpdates,
  RunProviderUpdate,
  SaveProviderUpdateSettings,
  SetProviderReleaseChannel,
} from "../../../wailsjs/go/main/App";
import { PROVIDER_UPDATES_KEY } from "./useProviderUpdates";
import type {
  ProviderUpdate,
  ProviderUpdateSettings,
  ProviderUpdateState,
} from "./types";

function setProviders(list: ProviderUpdate[] | null | undefined) {
  if (!list) return;
  setQueryData<ProviderUpdateState>(PROVIDER_UPDATES_KEY, (prev) => ({
    settings: prev?.settings ?? {
      checkProviders: true,
      autoUpdateProviders: false,
    },
    providers: list,
  }));
}

/**
 * Check one provider, or all of them when adapterId is empty. Quiet leaves a
 * failure to the caller's own words; the list is then empty.
 */
export async function checkProviders(
  adapterId = "",
  fresh = true,
  { quiet = false } = {},
): Promise<ProviderUpdate[]> {
  try {
    const list = (await CheckProviderUpdates(
      adapterId,
      fresh,
    )) as unknown as ProviderUpdate[];
    setProviders(list);
    return list ?? [];
  } catch (e) {
    if (!quiet) toast.error(errorText(e, "Couldn't check for updates"));
    return [];
  }
}

/** Updates one provider and returns its state after; nothing when it couldn't be asked. */
export async function runProviderUpdate(
  adapterId: string,
): Promise<ProviderUpdate | undefined> {
  try {
    return (await RunProviderUpdate(adapterId)) as unknown as ProviderUpdate;
  } catch (e) {
    toast.error(errorText(e, "Couldn't update the agent"));
    return undefined;
  }
}

export async function runAllProviderUpdates() {
  try {
    setProviders(
      (await RunAllProviderUpdates()) as unknown as ProviderUpdate[],
    );
  } catch (e) {
    toast.error(errorText(e, "Couldn't update the agents"));
  }
}

export async function setProviderChannel(p: ProviderUpdate, channel: string) {
  try {
    await SetProviderReleaseChannel(p.adapterId, channel);
    toast.success(`${p.displayName} now follows ${channel} releases`);
  } catch (e) {
    toast.error(errorText(e, "Couldn't change the release channel"));
  }
}

export async function saveProviderUpdateSettings(next: ProviderUpdateSettings) {
  setQueryData<ProviderUpdateState>(PROVIDER_UPDATES_KEY, (prev) => ({
    settings: next,
    providers: prev?.providers ?? [],
  }));
  try {
    const saved = (await trackSettingWrite(() =>
      SaveProviderUpdateSettings(next),
    )) as unknown as ProviderUpdateSettings;
    setQueryData<ProviderUpdateState>(PROVIDER_UPDATES_KEY, (prev) => ({
      settings: saved,
      providers: prev?.providers ?? [],
    }));
  } catch (e) {
    toast.error(errorText(e, "Couldn't save the setting"));
  }
}
