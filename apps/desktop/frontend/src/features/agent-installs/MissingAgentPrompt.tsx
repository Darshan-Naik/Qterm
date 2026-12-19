import { useEffect } from "react";
import { toast } from "sonner";
import { adapterDisplayLabel, type AgentAdapterOption } from "@/lib/providers";
import { AgentCLIInstalls, DefaultAdapterID, ListAgentCLIs } from "../../../wailsjs/go/main/App";
import { findInstall, type AgentInstall } from "./useAgentInstalls";
import { runAgentInstaller } from "./runAgentInstaller";

// Wait for the workspace to settle before asking.
const PROMPT_DELAY_MS = 2_500;

let prompted = false;

/** Once per launch: offers to install the default agent when its CLI is missing. */
export function MissingAgentPrompt() {
  useEffect(() => {
    if (prompted) return;
    const timer = window.setTimeout(() => {
      if (prompted) return;
      prompted = true;
      void (async () => {
        const [id, installs, clis] = await Promise.all([
          DefaultAdapterID(),
          AgentCLIInstalls(false),
          ListAgentCLIs(),
        ]);
        const row = findInstall((installs ?? []) as AgentInstall[], id);
        if (!row || row.installed) return;
        const name = adapterDisplayLabel((clis ?? []) as AgentAdapterOption[], id);
        toast(`${name} isn't installed`, {
          duration: 15_000,
          action: { label: "Install", onClick: () => void runAgentInstaller(id) },
        });
      })().catch(() => undefined);
    }, PROMPT_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, []);

  return null;
}
