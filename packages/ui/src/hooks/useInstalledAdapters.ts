import { useEffect, useMemo, useState } from "react";
import { DefaultAdapterID } from "../../wailsjs/go/main/App";
import { useAgentCLIs } from "@/queries";
import { useAgentAdapters, type AgentAdapter } from "./useAgentAdapters";

/** What the agent is for: some can only be used in a terminal, or only chat. */
export type AgentUse = "any" | "chat" | "crew";

const FITS: Record<AgentUse, (a: AgentAdapter) => boolean> = {
  any: () => true,
  chat: (a) => a.chat,
  crew: (a) => a.appTools,
};

/** The agents a picker offers for one use, and the one it starts on. */
export function useInstalledAdapters(enabled = true, use: AgentUse = "any", machineId = "") {
  const cliQuery = useAgentCLIs(enabled);
  const offered = useAgentAdapters(enabled, machineId);
  const [preferredId, setPreferredId] = useState("");

  const adapters = useMemo(() => offered.filter(FITS[use]), [offered, use]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void DefaultAdapterID()
      .then((id) => !cancelled && setPreferredId(id || ""))
      .catch(() => !cancelled && setPreferredId(""));
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  const preferred = adapters.some((a) => a.id === preferredId) ? preferredId : "";
  return {
    adapters,
    defaultAdapterId: preferred || adapters[0]?.id || "",
    loaded: !cliQuery.isLoading && cliQuery.data !== undefined,
  };
}
