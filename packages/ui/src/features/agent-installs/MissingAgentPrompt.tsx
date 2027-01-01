import { useEffect } from "react";
import { toast } from "sonner";
import { adapterDisplayLabel, type AgentCLI } from "@/lib/providers";
import { useUI } from "@/store/ui";
import { AgentCLIInstalls, DefaultAdapterID, ListAgentCLIs } from "../../../wailsjs/go/main/App";
import { findInstall, type AgentInstall } from "./useAgentInstalls";
import { runAgentInstaller } from "./runAgentInstaller";

// Wait for the workspace to settle before asking.
const PROMPT_DELAY_MS = 2_500;

let prompted = false;

/** Once per launch: offers to install the default agent when its CLI is missing. */
export function MissingAgentPrompt() {
  // Setup offers the install itself.
  const settingUp = useUI((s) => s.appMode === "setup");
  useEffect(() => {
    if (prompted || settingUp) return;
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
        if (!row || row.installed || !row.command) return;
        const name = adapterDisplayLabel((clis ?? []) as AgentCLI[], id);
        toast(`${name} isn't installed`, {
          duration: 15_000,
          action: { label: "Install", onClick: () => void runAgentInstaller(id) },
        });
      })().catch(() => undefined);
    }, PROMPT_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [settingUp]);

  return null;
}
