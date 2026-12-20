import { useEffect, useMemo, useState } from "react";
import { DefaultAdapterID } from "../../wailsjs/go/main/App";
import { filterInstalledAdapters, type AgentAdapterOption } from "@/lib/providers";
import { useAgentCLIs, useDisabledProviders } from "@/queries";

/**
 * Shared hook for installed, enabled agent CLIs and the user's preferred default adapter.
 * Reuses the central `useAgentCLIs` query cache instead of firing redundant IPC
 * calls from every dialog.
 */
export function useInstalledAdapters(enabled = true) {
  const query = useAgentCLIs(enabled);
  const { data: disabled } = useDisabledProviders(enabled);
  const [defaultAdapterId, setDefaultAdapterId] = useState("");

  const adapters = useMemo(() => {
    const off = (disabled as Record<string, boolean> | null | undefined) ?? {};
    return filterInstalledAdapters((query.data as AgentAdapterOption[] | undefined) ?? []).filter((a) => !off[a.id]);
  }, [query.data, disabled]);
  // Work that runs in the chat view (bots, automations) needs an agent that has one.
  const chatAdapters = useMemo(() => adapters.filter((a) => Boolean(a.features?.chat)), [adapters]);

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
    chatAdapters,
    defaultAdapterId: defaultAdapterId || adapters[0]?.id || "",
    loaded: !query.isLoading && query.data !== undefined,
  };
}
