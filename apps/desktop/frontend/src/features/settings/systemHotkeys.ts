import { setQueryData, useQuery } from "qortex-query-react";
import { toast } from "sonner";
import { errorMessage } from "@/lib/errorMessage";
import type { KeyChord } from "@/lib/shortcuts";
import { SaveSystemHotkey, SystemHotkeys } from "../../../wailsjs/go/main/App";

export type SystemHotkey = {
  id: string;
  /** Null while it is off. */
  chord?: KeyChord | null;
  default: KeyChord;
  /** Another app holds it, so it does nothing. */
  taken: boolean;
};

const KEY = ["system-hotkeys"] as const;

/** What each shortcut that works from any app is for, in the order they are listed. */
export const SYSTEM_HOTKEY_ROWS: { id: string; label: string; description: string; search: string }[] = [
  {
    id: "visor",
    label: "Show Qterm",
    description: "Shows or hides the window.",
    search: "show hide window visor global hotkey",
  },
  {
    id: "quick-entry",
    label: "Quick Entry",
    description: "A prompt box over any app.",
    search: "quick entry launcher prompt global",
  },
  {
    id: "bots",
    label: "Bots",
    description: "A list of your bots over any app.",
    search: "bots chat overlay bubbles floating global",
  },
];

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
