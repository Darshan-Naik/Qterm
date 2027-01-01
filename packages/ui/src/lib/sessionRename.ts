import { toast } from "sonner";
import { errorMessage } from "@/lib/errorMessage";
import { uiStore } from "@/store/ui";
import { RenameSession } from "../../wailsjs/go/main/App";

/**
 * Renames a session as the user typed it, everywhere it is shown. A name that
 * is refused (an orchestrator or bot owns the session) leaves the old one in place.
 */
export async function renameSession(sessionId: string, name: string): Promise<void> {
  const next = name.trim();
  const current = uiStore.get().sessions.find((s) => s.id === sessionId);
  if (!next || !current || current.name === next) return;
  try {
    if (!(await RenameSession(sessionId, next))) {
      toast.error("This session can't be renamed");
      return;
    }
    uiStore.set({
      sessions: uiStore.get().sessions.map((s) => (s.id === sessionId ? { ...s, name: next } : s)),
    });
  } catch (e) {
    toast.error(errorMessage(e, "Could not rename the session"));
  }
}
