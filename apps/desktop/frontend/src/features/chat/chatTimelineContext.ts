import { createContext, useContext } from "react";
import type { ChatBackgroundTask, ChatCommand, ChatFix, ChatItem } from "./types";

/** An extension's renderer for fenced blocks of one language. */
export type ChatExtensionBlock = {
  extensionId: string;
  language: string;
  entry: string;
  height?: number;
};

/**
 * What every row of a timeline shares: where the session works and what the
 * rows can do. Kept in a context so memoised rows needn't take a dozen props;
 * it changes only when one of these does, not per streamed token.
 */
export type ChatTimelineActions = {
  sessionId: string;
  cwd: string;
  projectId: string;
  /** Rows show but don't act (a read-only session or the side chat). */
  disabled: boolean;
  /** Retry is only offered on the failure that just happened: this item. */
  canRetry: boolean;
  retryItemId?: string;
  onFix?: (fix: ChatFix) => Promise<boolean>;
  onRunShell?: (command: string) => void | Promise<void>;
  onOpenFile?: (path: string) => void;
  /** The calls held on a request to the user: not under way, whatever their agent says. */
  waitingCalls: ReadonlySet<string>;
  /** False when git has no diff of the file to open. */
  onOpenDiff?: (path: string) => Promise<boolean>;
  /** Rewind and fork from a user message, where the agent can. */
  onRewind?: (item: ChatItem) => void;
  onFork?: (item: ChatItem) => void;
  /** Why rewind and fork can't be used right now; they stay visible and say so. */
  branchBlocked?: string;
  /** Open what a background task has done, in a pane beside the chat. */
  onOpenTask?: (task: ChatBackgroundTask) => void;
  /** Show a session the agent started beside the conversation. */
  onOpenStarted?: (sessionId: string) => void;
  extensionBlocks: ChatExtensionBlock[];
  /** The agent's commands and skills, so a sent skill chip can say what it does. */
  commands?: ChatCommand[];
  /** What was opened or shut by hand, by its id, where rows leave the page as they scroll away. */
  kept?: Map<string, boolean>;
};

export const NO_CALLS: ReadonlySet<string> = new Set();

const EMPTY: ChatTimelineActions = {
  sessionId: "",
  cwd: "",
  projectId: "",
  disabled: true,
  canRetry: false,
  waitingCalls: NO_CALLS,
  extensionBlocks: [],
};

export const ChatTimelineContext = createContext<ChatTimelineActions>(EMPTY);

export function useChatTimeline(): ChatTimelineActions {
  return useContext(ChatTimelineContext);
}
