import { useEffect, useMemo, useState } from "react";
import { DefaultAdapterID } from "../../wailsjs/go/main/App";
import { filterInstalledAdapters, type AgentAdapterOption } from "@/lib/providers";
import { useAgentCLIs } from "@/queries";

/**
 * Shared hook for installed agent CLIs and the user's preferred default adapter.
 * Reuses the central `useAgentCLIs` query cache instead of firing redundant IPC
 * calls from every dialog.
 */
export function useInstalledAdapters(enabled = true) {
  const query = useAgentCLIs(enabled);
  const [defaultAdapterId, setDefaultAdapterId] = useState("");

  const adapters = useMemo(
    () => filterInstalledAdapters((query.data as AgentAdapterOption[] | undefined) ?? []),
    [query.data]
  );

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void DefaultAdapterID()
      .then((id) => {
        if (!cancelled) setDefaultAdapterId(id || "");
      })
      .catch(() => {
        if (!cancelled) setDefaultAdapterId("");
      });
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  return {
    adapters,
    defaultAdapterId: defaultAdapterId || adapters[0]?.id || "",
    loaded: !query.isLoading && query.data !== undefined,
  };
}
