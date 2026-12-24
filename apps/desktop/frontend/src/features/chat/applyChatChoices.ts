import {
  ChatSetEffort,
  ChatSetModel,
  ChatSetPermissionMode,
} from "../../../wailsjs/go/main/App";
import type { ChatChoices } from "./chatChoices";

/**
 * Applies choices made before a chat started to its new session, where they
 * differ from what it started with. Model goes first: the effort levels on
 * offer belong to it. Each is best effort; a refused one leaves the agent's
 * default.
 */
export async function applyChatChoices(
  sessionId: string,
  choices: ChatChoices,
  startedWith: ChatChoices = {}
): Promise<void> {
  const changed = (key: keyof ChatChoices) => (choices[key] ?? "") !== (startedWith[key] ?? "");
  if (changed("model")) await ChatSetModel(sessionId, choices.model ?? "").catch(() => undefined);
  if (changed("effort")) await ChatSetEffort(sessionId, choices.effort ?? "").catch(() => undefined);
  if (changed("permissionMode")) {
    await ChatSetPermissionMode(sessionId, choices.permissionMode ?? "").catch(() => undefined);
  }
}
