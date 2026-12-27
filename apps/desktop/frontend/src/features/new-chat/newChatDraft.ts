import type { ComposerAttachment } from "@/features/chat/composer/attachments";
import type { ChatBoosts } from "@/features/agent-choices";
import type { ChatChoices } from "@/features/chat";
import { setUnsaved } from "@/lib/unsavedWork";
import { DEFAULT_SCHEDULE_SETUP, type ScheduleSetupState } from "./ScheduleSetup";
import { DEFAULT_BOT_SETUP, type BotSetupState } from "./BotSetup";
import type { NewChatKind } from "./newChatMemory";
import { DEFAULT_ORCHESTRATOR_SETUP, type OrchestratorSetupState } from "./OrchestratorSetup";

/** What is set up in the New tab but not sent yet. */
export type NewChatDraft = {
  kind: NewChatKind;
  /** Null follows the sidebar's project and worktree; "" is Home. */
  projectId: string | null;
  /** A linked worktree of that project to run in. "" is the project's own folder. */
  worktree: string;
  /** The agent picked per kind. None picked shows the default. */
  agents: Partial<Record<NewChatKind, string>>;
  /** Mode, model and effort per kind and agent (see choiceKey), once changed. */
  choices: Record<string, ChatChoices>;
  /** Faster answers or ultracode, by agent: they go with the chat this starts, and no further. */
  boosts: Record<string, ChatBoosts>;
  text: string;
  attachments: ComposerAttachment[];
  orchestrator: OrchestratorSetupState;
  schedule: ScheduleSetupState;
  bot: BotSetupState;
};

export const EMPTY_NEW_CHAT_DRAFT: NewChatDraft = {
  kind: "session",
  projectId: null,
  worktree: "",
  agents: {},
  choices: {},
  boosts: {},
  text: "",
  attachments: [],
  orchestrator: DEFAULT_ORCHESTRATOR_SETUP,
  schedule: DEFAULT_SCHEDULE_SETUP,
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

const followers = new Set<(next: NewChatDraft) => void>();

/** Hears when the draft is changed from outside the panel. */
export function onNewChatDraft(cb: (next: NewChatDraft) => void): () => void {
  followers.add(cb);
  return () => {
    followers.delete(cb);
  };
}

/** Back to where the sidebar is, whatever was picked in the tab before. */
export function followSidebarPlace(): void {
  if (draft.projectId === null) return;
  writeNewChatDraft({ ...draft, projectId: null, worktree: "" });
  for (const cb of followers) cb(draft);
}

export function clearNewChatDraft(): void {
  writeNewChatDraft(EMPTY_NEW_CHAT_DRAFT);
}
