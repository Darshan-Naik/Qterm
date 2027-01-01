import { dropSessionOnPane } from "@/lib/sessionDrag";
import { uiStore } from "@/store/ui";
import { CreateSession, WriteSession } from "../../../wailsjs/go/main/App";

/**
 * Opens a terminal in the session's project, beside the chat, and runs a
 * command in it. Used for fixes that need the user (a sign-in opens a browser
 * and may ask questions), so they run where the user can see and answer.
 */
export async function runInTerminal(opts: {
  projectId: string;
  cwd: string;
  name: string;
  command: string;
  besidePaneId?: string;
}): Promise<string> {
  const sess = await CreateSession(opts.projectId, opts.name, opts.cwd);
  const state = uiStore.get();
  if (!state.sessions.some((s) => s.id === sess.id)) {
    uiStore.set({
      sessions: [
        ...state.sessions,
        {
          id: sess.id,
          name: sess.name,
          projectId: sess.projectId || "",
          cwd: sess.cwd,
          createdAt: new Date().toISOString(),
        },
      ],
    });
  }
  const pane = opts.besidePaneId || uiStore.get().focusedPaneId;
  if (pane) await dropSessionOnPane(sess.id, pane, "right");
  await WriteSession(sess.id, `${opts.command}\r`);
  return sess.id;
}
