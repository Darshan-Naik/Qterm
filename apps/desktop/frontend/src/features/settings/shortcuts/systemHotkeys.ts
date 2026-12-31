import { setQueryData, useQuery } from "qortex-query-react";
import { toast } from "sonner";
import { errorMessage } from "@/lib/errorMessage";
import type { KeyChord } from "@/lib/shortcuts";
import { SETTINGS, type SettingSpec } from "../settingsCatalog";
import { SaveSystemHotkey, SystemHotkeys } from "../../../../wailsjs/go/main/App";

export type SystemHotkey = {
  id: string;
  /** Null while it is off. */
  chord?: KeyChord | null;
  default: KeyChord;
  /** Another app holds it, so it does nothing. */
  taken: boolean;
};

const KEY = ["system-hotkeys"] as const;

/** The setting each one is, in the order they are listed. */
export const SYSTEM_HOTKEYS: Record<string, SettingSpec> = {
  visor: SETTINGS.showWindow,
  "quick-entry": SETTINGS.quickEntry,
  bots: SETTINGS.botsShortcut,
};

export function useSystemHotkeys(): SystemHotkey[] {
  const { data } = useQuery<SystemHotkey[]>(KEY, {
    fetcher: async () => ((await SystemHotkeys()) ?? []) as SystemHotkey[],
    staleTime: 0,
    persist: true,
  });
  return data ?? [];
}

/** Null turns it off. One the system refuses leaves the shortcut as it was. */
export async function saveSystemHotkey(id: string, chord: KeyChord | null) {
  try {
    setQueryData(KEY, (await SaveSystemHotkey(id, chord)) ?? []);
  } catch (e) {
    toast.error(errorMessage(e, "Could not set that shortcut"));
  }
}
