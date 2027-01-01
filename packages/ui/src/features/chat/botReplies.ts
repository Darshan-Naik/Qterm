import { isBotSilentReply, splitBotReply } from "./botMessages.ts";
import type { ChatItem } from "./types.ts";

// What a bot has said in its conversation, one entry per turn it spoke in.
// Main counts the unread ones by it (internal/bots/replies.go) and the chat
// views place their New line by it, so the two can't disagree about what a
// reply is.

export type BotReply = {
  /** First and last assistant item ids in that turn. */
  firstId: string;
  itemId: string;
};

/** `working`: the last turn is still being written, so it isn't a reply yet. */
export function botReplies(items: readonly ChatItem[], working: boolean): BotReply[] {
  const out: BotReply[] = [];
  let current: BotReply | null = null;
  for (const item of items) {
    if (item.kind === "user") {
      current = null;
      continue;
    }
    if (item.kind !== "assistant" || isBotSilentReply(item.text)) continue;
    if (current) {
      current.itemId = item.id;
    } else {
      current = { firstId: item.id, itemId: item.id };
      out.push(current);
    }
  }
  if (working && current) out.pop();
  return out;
}

/** Assistant item ids whose opening connection warning repeats the reply before them. */
export function repeatedWarningIds(items: readonly ChatItem[]): Set<string> {
  const out = new Set<string>();
  let prevWarning: string | null = null;
  for (const item of items) {
    if (item.kind !== "assistant") continue;
    const { warning } = splitBotReply(item.text ?? "");
    if (warning && warning === prevWarning) out.add(item.id);
    prevWarning = warning;
  }
  return out;
}
