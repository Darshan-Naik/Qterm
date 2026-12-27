import { toast } from "sonner";
import { SendPromptToSession, WriteSession } from "../../../wailsjs/go/main/App";
import { workingSessionId } from "@/lib/workingSession";
import { uiStore } from "@/store/store";
import { agentInsertText, expandSnippetBody, snippetTarget, snippetWriteText } from "./expand";
import { focusedProjectId } from "./focus";
import type { Snippet } from "./types";

/** Run a snippet in a new terminal in its project (or the focused one's). */
async function runInNewTerminal(snippet: Snippet): Promise<boolean> {
  const { projects } = uiStore.get();
  const projectId =
    (snippet.projectId && projects.some((p) => p.id === snippet.projectId) ? snippet.projectId : null) ??
    focusedProjectId() ??
    "";
  try {
    const { createTerminal } = await import("@/lib/sessions");
    const info = await createTerminal(projectId, snippet.name || undefined);
    const body = expandSnippetBody(snippet.body, { cwd: info.cwd });
    const text = snippetWriteText(body, true);
    if (text.trim()) await WriteSession(info.id, text);
    const id = info.id;
    void import("@/features/terminal/sessionTerminals").then((m) => m.focusTerminal(id));
    return true;
  } catch {
    toast.error("Could not open a terminal");
    return false;
  }
}

/** Insert a snippet into the focused terminal, or run it in a new one. */
export async function insertSnippet(snippet: Snippet): Promise<boolean> {
  if (!snippet.body.trim()) {
    toast.error("This snippet is empty");
    return false;
  }
  if (snippet.newTerminal) return runInNewTerminal(snippet);
  const { sessions } = uiStore.get();
  const focusedSessionId = workingSessionId(uiStore.get());
  if (!focusedSessionId) {
    toast.error("Focus a session first");
    return false;
  }
  const session = sessions.find((s) => s.id === focusedSessionId);
  const body = expandSnippetBody(snippet.body, { cwd: session?.cwd });
  const target = snippetTarget(session);
  const id = focusedSessionId;
  try {
    if (target === "chat") {
      // A chat has no terminal to type into: sent, or left in its composer.
      if (snippet.send) await SendPromptToSession(id, body);
      else window.dispatchEvent(new CustomEvent("qterm:chat-insert", { detail: { sessionId: id, text: body } }));
      return true;
    }
    if (target === "agent-terminal" && snippet.send) {
      // Sent around whatever is half-typed there, Enter as its own write.
      await SendPromptToSession(id, body);
    } else if (target === "agent-terminal") {
      await WriteSession(id, agentInsertText(body));
    } else if (snippet.send) {
      await WriteSession(id, snippetWriteText(body, true));
    } else {
      // Inserted, not run: pasted, so its line breaks wait for the user too.
      const { pasteIntoTerminal } = await import("@/features/terminal/sessionTerminals");
      if (!pasteIntoTerminal(id, body)) await WriteSession(id, body);
    }
  } catch {
    toast.error("Could not insert snippet");
    return false;
  }
  void import("@/features/terminal/sessionTerminals").then((m) => {
    m.focusTerminal(id);
  });
  return true;
}
