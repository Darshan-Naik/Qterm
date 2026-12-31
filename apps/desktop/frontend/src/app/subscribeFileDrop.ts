import { uiStore } from "@/store/ui";
import { dropPathsInTerminal } from "@/features/terminal/dropPaths";
import { isSessionDragActive } from "@/lib/sessionDrag";
import { workingSessionId } from "@/lib/workingSession";
import { importDroppedFiles } from "@/features/files";
import { isNewChatTab } from "@/features/new-chat/newChatTab";
import { followSidebarPlace } from "@/features/new-chat/newChatDraft";
import { addProjects } from "@/lib/addProjects";
import { FILE_DROP_ATTR } from "@/lib/fileDrop";
import { toast } from "sonner";
import { OnFileDrop, OnFileDropOff } from "../../wailsjs/runtime/runtime";

function sessionIdAtPoint(x: number, y: number): string {
  const el = document.elementFromPoint(x, y) as HTMLElement | null;
  const host = el?.closest?.("[data-session-id]") as HTMLElement | null;
  return String(host?.dataset?.sessionId || "").trim();
}

/** Folders dropped where nothing takes files are projects to add. */
async function addDroppedProjects(paths: string[]) {
  const result = await addProjects(paths);
  if (!result) return;
  // The New tab goes along, whatever was picked in it.
  followSidebarPlace();
  const { last, added } = result;
  if (added > 1) toast.success(`Added ${added} projects`);
  else toast.success(added ? `Added “${last.name}”` : `Switched to “${last.name}”`);
}

/**
 * OS file/folder drop. Over the files panel it imports into the folder under
 * the cursor. A folder outside everything that takes files (a prompt box, a
 * terminal) is a project to add; the rest goes to the chat or terminal under
 * the cursor (fallback: focused session), same as iTerm / Ghostty / VS Code.
 */
export function subscribeFileDrop(): () => void {
  // Wails v3 only delivers drops that hit a marked drop target.
  const root = document.documentElement;
  root.setAttribute(FILE_DROP_ATTR, "");

  const off = OnFileDrop((x, y, paths, onlyFolders) => {
    // Sidebar→pane session drags can also fire Wails file-drop with empty paths.
    if (isSessionDragActive()) return;
    if (!paths?.length) return;
    const el = document.elementFromPoint(x, y);
    if (importDroppedFiles(el, paths)) return;
    if (onlyFolders && el?.closest(`[${FILE_DROP_ATTR}]`) === root) {
      void addDroppedProjects(paths);
      return;
    }

    let sessionId = sessionIdAtPoint(x, y);
    if (!sessionId) {
      sessionId = String(workingSessionId(uiStore.get()) || "").trim();
    }
    if (!sessionId) return;

    // A chat takes the files in its composer, not in its hidden shell.
    if (isNewChatTab(sessionId) || uiStore.get().sessions.find((s) => s.id === sessionId)?.view === "chat") {
      window.dispatchEvent(new CustomEvent("qterm:chat-drop", { detail: { sessionId, paths } }));
      return;
    }

    dropPathsInTerminal(sessionId, paths);
  }, false);

  return () => {
    root.removeAttribute(FILE_DROP_ATTR);
    off();
    OnFileDropOff();
  };
}
