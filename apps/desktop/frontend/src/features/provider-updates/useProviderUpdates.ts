import { useEffect } from "react";
import { setQueryData } from "qortex-query-react";
import { ProviderUpdates } from "../../../wailsjs/go/main/App";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import type { ProviderUpdate, ProviderUpdateState } from "./types";
import { useQueryWhen } from "@/queries/useQueryWhen";

export const PROVIDER_UPDATES_KEY = ["provider-updates"] as const;

const EMPTY: ProviderUpdateState = {
  settings: { checkProviders: true, autoUpdateProviders: false },
  providers: [],
};

const CHANGED = "providers:update-changed";

/** Hears every provider's state each time one changes. */
export function onProviderUpdates(fn: (list: ProviderUpdate[]) => void): () => void {
  const off = (EventsOn as any)(CHANGED, (list: ProviderUpdate[] | null) => fn(list ?? []));
  return () => off?.();
}

let subscribed = false;

// Main owns every provider's state and sends it as checks and updates run,
// so one listener keeps every view current.
function ensureSubscribed() {
  if (subscribed) return;
  subscribed = true;
  (EventsOn as any)(
    CHANGED,
    (list: ProviderUpdate[] | null) => {
      setQueryData<ProviderUpdateState>(PROVIDER_UPDATES_KEY, (prev) => ({
        settings: prev?.settings ?? EMPTY.settings,
        providers: list ?? [],
      }));
    },
  );
}

/** Each agent CLI's version and update state, plus the update switches. */
export function useProviderUpdates(enabled = true) {
  useEffect(() => {
    if (enabled) ensureSubscribed();
  }, [enabled]);
  return useQueryWhen(PROVIDER_UPDATES_KEY, {
    fetcher: async () => {
      const state = (await ProviderUpdates()) as unknown as ProviderUpdateState;
      return { settings: state.settings, providers: state.providers ?? [] };
    },
    enabled,
    staleTime: 30_000,
    persist: true,
    refetchOnSubscribe: "always",
  });
}

/** One provider's state, when main has it. */
export function useProviderUpdate(adapterId: string) {
  const q = useProviderUpdates();
  return q.data?.providers.find((p) => p.adapterId === adapterId);
}
