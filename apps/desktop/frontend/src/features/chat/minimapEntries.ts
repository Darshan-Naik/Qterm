import { closingReplyPreview } from "./markdownHelpers.ts";
import type { ChatItem } from "./types.ts";

/** One of the user's messages on the minimap, and where its exchange ended up. */
export type ChatMinimapEntry = { id: string; prompt: string; reply?: string };

/**
 * The landmarks of a conversation: each message the user sent, with how its reply
 * ended. What an agent or the app sent isn't one of theirs. The reply still being
 * written is left out until its turn ends, and `prev` is returned while nothing changed:
 * this runs on every piece of a streamed reply.
 */
export function minimapEntries(
  items: readonly ChatItem[],
  working: boolean,
  promptOf: (item: ChatItem) => string | null,
  prev: ChatMinimapEntry[] = []
): ChatMinimapEntry[] {
  const next: ChatMinimapEntry[] = [];
  let reply: ChatItem | undefined;
  let last = true;
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i];
    if (item.kind === "assistant" && item.text?.trim()) reply ??= item;
    if (item.kind !== "user") continue;
    const prompt = promptOf(item);
    if (prompt !== null) {
      const said = reply && !(last && working) ? closingReplyPreview(reply.text ?? "") : "";
      next.push(said ? { id: item.id, prompt, reply: said } : { id: item.id, prompt });
    }
    reply = undefined;
    last = false;
  }
  next.reverse();
  const same =
    prev.length === next.length &&
    prev.every((e, i) => e.id === next[i].id && e.prompt === next[i].prompt && e.reply === next[i].reply);
  return same ? prev : next;
}

/**
 * The last entry whose message starts at or above `line`, by halving. One that
 * isn't on the page (above the mounted tail) counts as above it.
 */
export function entryBeingRead(
  entries: readonly { id: string }[],
  line: number,
  topOf: (id: string) => number | undefined
): string | null {
  let low = 0;
  let high = entries.length - 1;
  let best: string | null = null;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const top = topOf(entries[middle].id);
    if (top !== undefined && top > line) high = middle - 1;
    else {
      best = entries[middle].id;
      low = middle + 1;
    }
  }
  return best;
}
