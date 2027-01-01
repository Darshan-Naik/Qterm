import { toast } from "sonner";
import { uiStore } from "@/store/ui";
import { SetSessionView } from "../../../wailsjs/go/main/App";
import { isSessionViewLocked } from "./viewLock";

/** The one way to switch a session between chat and terminal (pane switch, menu, palette, shortcut). */
export async function switchSessionView(sessionId: string, nextView: "chat" | "cli") {
  if (nextView !== "chat" && (await isSessionViewLocked(sessionId))) {
    toast.message("This session stays in chat");
    return;
  }
  try {
    await SetSessionView(sessionId, nextView);
    uiStore.set({
      sessions: uiStore.get().sessions.map((s) =>
        s.id === sessionId ? { ...s, view: nextView } : s
      ),
    });
  } catch (e) {
    toast.error(String((e as { message?: string })?.message || e || "Could not switch view"));
  }
}
