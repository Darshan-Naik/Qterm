import {
  ChatSetEffort,
  ChatSetModel,
  ChatSetPermissionMode,
} from "../../../wailsjs/go/main/App";
import type { ChatChoices } from "./chatChoices";

/**
 * Applies choices made before a chat started to its new session. Model goes
 * first: the effort levels on offer belong to it. Each is best effort; a
 * refused one leaves the agent's default.
 */
export async function applyChatChoices(sessionId: string, choices: ChatChoices): Promise<void> {
  if (choices.model) await ChatSetModel(sessionId, choices.model).catch(() => undefined);
  if (choices.effort) await ChatSetEffort(sessionId, choices.effort).catch(() => undefined);
  if (choices.permissionMode) {
    await ChatSetPermissionMode(sessionId, choices.permissionMode).catch(() => undefined);
  }
}
