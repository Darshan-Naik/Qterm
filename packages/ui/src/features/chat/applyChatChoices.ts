import {
  ChatSetEffort,
  ChatSetModel,
  ChatSetPermissionMode,
} from "../../../wailsjs/go/main/App";
import type { ChatChoices } from "./chatChoices";
import { invalidateChatDefaults } from "./useChatDefaults";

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
  let updated = false;
  if (changed("model")) {
    await ChatSetModel(sessionId, choices.model ?? "").catch(() => undefined);
    updated = true;
  }
  if (changed("effort")) {
    await ChatSetEffort(sessionId, choices.effort ?? "").catch(() => undefined);
    updated = true;
  }
  // Left unset it isn't a pick, and the chat keeps the mode it started in.
  if (choices.permissionMode && changed("permissionMode")) {
    await ChatSetPermissionMode(sessionId, choices.permissionMode).catch(() => undefined);
    updated = true;
  }
  if (updated) invalidateChatDefaults();
}
