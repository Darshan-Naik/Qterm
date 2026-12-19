import { setQueryData } from "qortex-query-react";
import { toast } from "sonner";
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

function errorText(e: unknown, fallback: string): string {
  return String((e as { message?: string })?.message || e || fallback);
}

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

/** Check one provider, or all of them when adapterId is empty. */
export async function checkProviders(adapterId = "", fresh = true) {
  try {
    setProviders(
      (await CheckProviderUpdates(
        adapterId,
        fresh,
      )) as unknown as ProviderUpdate[],
    );
  } catch (e) {
    toast.error(errorText(e, "Couldn't check for updates"));
  }
}

export async function runProviderUpdate(adapterId: string) {
  try {
    await RunProviderUpdate(adapterId);
  } catch (e) {
    toast.error(errorText(e, "Couldn't update the agent"));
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
    const saved = (await SaveProviderUpdateSettings(
      next,
    )) as unknown as ProviderUpdateSettings;
    setQueryData<ProviderUpdateState>(PROVIDER_UPDATES_KEY, (prev) => ({
      settings: saved,
      providers: prev?.providers ?? [],
    }));
  } catch (e) {
    toast.error(errorText(e, "Couldn't save the setting"));
  }
}
