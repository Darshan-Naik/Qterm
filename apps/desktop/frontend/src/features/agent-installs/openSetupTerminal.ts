import { toast } from "sonner";
import { errorMessage } from "@/lib/errorMessage";
import { dropSessionOnPane } from "@/lib/sessionDrag";
import { focusSession } from "@/lib/sessions";
import { uiStore } from "@/store/ui";
import { ListSessions } from "../../../wailsjs/go/main/App";

/**
 * Shows a terminal main opened to set an agent up, where the user can watch
 * and answer it: beside the given pane when there is one, else in the focused
 * one.
 */
export async function openSetupTerminal(
  start: () => Promise<string>,
  failed: string,
  besidePaneId?: string
): Promise<boolean> {
  let id = "";
  try {
    id = await start();
  } catch (e) {
    toast.error(errorMessage(e, failed));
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
          name: sess?.name || "Set up",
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
