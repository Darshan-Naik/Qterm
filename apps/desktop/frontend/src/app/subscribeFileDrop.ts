import { uiStore } from "@/store/ui";
import { dropPathsInTerminal } from "@/features/terminal/dropPaths";
import { isSessionDragActive } from "@/lib/sessionDrag";
import { workingSessionId } from "@/lib/workingSession";
import { importDroppedFiles } from "@/features/files";
import { OnFileDrop, OnFileDropOff } from "../../wailsjs/runtime/runtime";

function sessionIdAtPoint(x: number, y: number): string {
  const el = document.elementFromPoint(x, y) as HTMLElement | null;
  const host = el?.closest?.("[data-session-id]") as HTMLElement | null;
  return String(host?.dataset?.sessionId || "").trim();
}

/**
 * OS file/folder drop. Over the files panel it imports into the folder under
 * the cursor; anywhere else the shell-quoted paths go into the pane under the
 * cursor (fallback: focused session), same as iTerm / Ghostty / VS Code.
 */
export function subscribeFileDrop(): () => void {
  // Wails v3 only delivers drops that hit a marked drop target.
  const root = document.documentElement;
  root.setAttribute("data-file-drop-target", "");

  const off = OnFileDrop((x: number, y: number, paths: string[]) => {
    // Sidebar→pane session drags can also fire Wails file-drop with empty paths.
    if (isSessionDragActive()) return;
    if (!paths?.length) return;
    if (importDroppedFiles(document.elementFromPoint(x, y), paths)) return;

    let sessionId = sessionIdAtPoint(x, y);
    if (!sessionId) {
      sessionId = String(workingSessionId(uiStore.get()) || "").trim();
    }
    if (!sessionId) return;

    // A chat takes the files in its composer, not in its hidden shell.
    if (uiStore.get().sessions.find((s) => s.id === sessionId)?.view === "chat") {
      window.dispatchEvent(new CustomEvent("qterm:chat-drop", { detail: { sessionId, paths } }));
      return;
    }

    dropPathsInTerminal(sessionId, paths);
  }, false);

  return () => {
    root.removeAttribute("data-file-drop-target");
    off();
    OnFileDropOff();
  };
}
