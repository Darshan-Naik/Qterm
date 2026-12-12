import { toast } from "sonner";
import { uiStore } from "@/store/ui";
import { SetSessionView } from "../../../wailsjs/go/main/App";

export async function switchSessionView(sessionId: string, nextView: "chat" | "cli") {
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
