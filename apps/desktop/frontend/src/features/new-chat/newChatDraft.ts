import type { ComposerAttachment } from "@/features/chat/composer/attachments";
import { setUnsaved } from "@/lib/unsavedWork";
import { DEFAULT_AUTOMATION_SETUP, type AutomationSetupState } from "./AutomationSetup";
import { DEFAULT_BOT_SETUP, type BotSetupState } from "./BotSetup";
import { DEFAULT_TEAM_SETUP, type TeamSetupState } from "./TeamSetup";

/** What is typed in the New tab but not sent yet. */
export type NewChatDraft = {
  text: string;
  attachments: ComposerAttachment[];
  team: TeamSetupState;
  automation: AutomationSetupState;
  bot: BotSetupState;
};

export const EMPTY_NEW_CHAT_DRAFT: NewChatDraft = {
  text: "",
  attachments: [],
  team: DEFAULT_TEAM_SETUP,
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
  setUnsaved("new-chat", next.text.trim() !== "" || next.attachments.length > 0);
}

export function clearNewChatDraft(): void {
  writeNewChatDraft(EMPTY_NEW_CHAT_DRAFT);
}
