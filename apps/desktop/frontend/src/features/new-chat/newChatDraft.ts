import type { ComposerAttachment } from "@/features/chat/composer/attachments";
import { DEFAULT_AUTOMATION_SETUP, type AutomationSetupState } from "./AutomationSetup";
import { DEFAULT_BOT_SETUP, type BotSetupState } from "./BotSetup";
import { DEFAULT_ORCHESTRATOR_SETUP, type OrchestratorSetupState } from "./OrchestratorSetup";

/** What is typed in the New tab but not sent yet. */
export type NewChatDraft = {
  text: string;
  attachments: ComposerAttachment[];
  orchestrator: OrchestratorSetupState;
  automation: AutomationSetupState;
  bot: BotSetupState;
};

export const EMPTY_NEW_CHAT_DRAFT: NewChatDraft = {
  text: "",
  attachments: [],
  orchestrator: DEFAULT_ORCHESTRATOR_SETUP,
  automation: DEFAULT_AUTOMATION_SETUP,
  bot: DEFAULT_BOT_SETUP,
};

/**
 * Outside React: the panel unmounts when another tab in its pane is picked,
 * and a half-written prompt has to be there on the way back.
 */
let draft: NewChatDraft = EMPTY_NEW_CHAT_DRAFT;

export function readNewChatDraft(): NewChatDraft {
  return draft;
}

export function writeNewChatDraft(next: NewChatDraft): void {
  draft = next;
}

export function clearNewChatDraft(): void {
  draft = EMPTY_NEW_CHAT_DRAFT;
}
