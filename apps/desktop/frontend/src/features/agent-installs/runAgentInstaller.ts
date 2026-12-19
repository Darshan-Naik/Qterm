import { toast } from "sonner";
import { errorMessage } from "@/lib/errorMessage";
import { dropSessionOnPane } from "@/lib/sessionDrag";
import { focusSession } from "@/lib/sessions";
import { uiStore } from "@/store/ui";
import { ListSessions, RunAgentCLIInstaller } from "../../../wailsjs/go/main/App";

/**
 * Runs an agent's installer in a new terminal the user can watch and answer.
 * Beside the given pane when there is one, else in the focused pane.
 */
export async function runAgentInstaller(adapterId: string, besidePaneId?: string): Promise<boolean> {
  let id = "";
  try {
    id = await RunAgentCLIInstaller(adapterId);
  } catch (e) {
    toast.error(errorMessage(e, "Couldn't start the installer"));
    return false;
  }
  const state = uiStore.get();
  if (!state.sessions.some((s) => s.id === id)) {
    const live = ((await ListSessions().catch(() => [])) ?? []) as any[];
    const sess = live.find((s) => s?.id === id);
    uiStore.set({
      sessions: [
        ...uiStore.get().sessions,
        {
          id,
          name: sess?.name || "Install",
          projectId: sess?.projectId || "",
          cwd: sess?.cwd || "",
          createdAt: new Date().toISOString(),
        },
      ],
    });
  }
  if (besidePaneId) await dropSessionOnPane(id, besidePaneId, "right");
  else await focusSession(id);
  return true;
}
