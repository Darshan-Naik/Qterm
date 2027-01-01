import type { ComposerAttachment } from "@/features/chat/composer/attachments";
import type { ChatBoosts } from "@/features/agent-choices";
import type { ChatChoices } from "@/features/chat";
import { useSyncExternalStore } from "react";
import { setUnsaved } from "@/lib/unsavedWork";
import type { NewChatKind } from "./newChatMemory";
import { NO_NEW_WORKTREE, type NewWorktree } from "./newWorktree";
import {
  DEFAULT_BOT_SETUP,
  DEFAULT_ORCHESTRATOR_SETUP,
  DEFAULT_SCHEDULE_SETUP,
  type BotSetupState,
  type OrchestratorSetupState,
  type ScheduleSetupState,
} from "./setupDefaults";

/** What is set up in the New tab but not sent yet. */
export type NewChatDraft = {
  kind: NewChatKind;
  /**
   * Null follows the sidebar's project and worktree while that is on this Mac;
   * "" is Home. Another machine is only ever picked: its Home or a project there.
   */
  projectId: string | null;
  /** A linked worktree of that project to run in. "" is the project's own folder. */
  worktree: string;
  /** Or a worktree made for it as it is sent. */
  newWorktree: NewWorktree;
  /** The agent picked per kind. None picked shows the default. */
  agents: Partial<Record<NewChatKind, string>>;
  /** Mode, model and effort per kind and agent (see choiceKey), once changed. */
  choices: Record<string, ChatChoices>;
  /** Faster answers or ultracode, by agent: they go with the chat this starts, and no further. */
  boosts: Record<string, ChatBoosts>;
  /** The account picked for it, by computer and agent. None picked is the one in use there. */
  accounts: Record<string, string>;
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
  newWorktree: NO_NEW_WORKTREE,
  agents: {},
  choices: {},
  boosts: {},
  accounts: {},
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

const kindListeners = new Set<() => void>();

export function writeNewChatDraft(next: NewChatDraft): void {
  const kindChanged = next.kind !== draft.kind;
  draft = next;
  if (kindChanged) for (const fn of kindListeners) fn();
  setUnsaved("new-chat", next.text.trim() !== "" || next.attachments.length > 0);
}

function subscribeKind(fn: () => void) {
  kindListeners.add(fn);
  return () => kindListeners.delete(fn);
}

/** What the New tab is about to start, for its title. */
export function useNewChatKind(): NewChatKind {
  return useSyncExternalStore(subscribeKind, () => draft.kind);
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
  writeNewChatDraft({ ...draft, projectId: null, worktree: "", newWorktree: NO_NEW_WORKTREE });
  for (const cb of followers) cb(draft);
}

export function clearNewChatDraft(): void {
  writeNewChatDraft(EMPTY_NEW_CHAT_DRAFT);
}
