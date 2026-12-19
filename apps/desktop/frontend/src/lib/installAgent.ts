import { toast } from "sonner";
import { dropSessionOnPane } from "@/lib/sessionDrag";
import { focusSession } from "@/lib/sessions";
import { openSettings, uiStore } from "@/store/ui";
import { runAgentInstaller } from "./agentInstalls";

const APPEAR_TIMEOUT_MS = 3000;

async function waitForSession(id: string): Promise<boolean> {
  const deadline = performance.now() + APPEAR_TIMEOUT_MS;
  while (performance.now() < deadline) {
    if (uiStore.get().sessions.some((s) => s.id === id)) return true;
    await new Promise((resolve) => window.setTimeout(resolve, 100));
  }
  return false;
}

/**
 * Runs an agent's installer in a terminal beside the given pane, where the
 * user can watch and answer it. The picker updates when the install check
 * reports the change.
 */
export async function installAgentInTerminal(
  agent: { id: string; name: string; installCommand?: string },
  besidePaneId?: string | null
): Promise<boolean> {
  const id = await runAgentInstaller(agent.id);
  if (!id) {
    toast.error(`Couldn't start the ${agent.name} installer`, {
      description: agent.installCommand ? `Run "${agent.installCommand}" in a terminal.` : undefined,
      action: { label: "Providers", onClick: () => openSettings("agent") },
    });
    return false;
  }
  if (!(await waitForSession(id))) return true;
  const pane = besidePaneId ?? uiStore.get().focusedPaneId;
  if (pane) await dropSessionOnPane(id, pane, "right");
  else await focusSession(id);
  return true;
}
