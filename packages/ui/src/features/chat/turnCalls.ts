import { appToolName } from "../prompt/invocations.ts";
import { isPlanLikeItem, isPlanToolName } from "./planSteps.ts";
import type { ChatItem } from "./types.ts";

/**
 * A call that is not one of the agent's steps: what it did is shown some other
 * way (the checklist, the closing question, a bot's face), or it only looked up
 * a tool to use. A lookup that failed still shows.
 */
export function isBookkeepingCall(item: ChatItem): boolean {
  if (item.kind !== "tool") return false;
  let known = decided.get(item);
  if (known === undefined) decided.set(item, (known = readsAsBookkeeping(item)));
  return known;
}

// Asked of every call each time the conversation changes; an item never does.
const decided = new WeakMap<ChatItem, boolean>();

function readsAsBookkeeping(item: ChatItem): boolean {
  const name = item.name || "";
  if (name === "ToolSearch") return item.status !== "error";
  const own = appToolName(name) ?? name;
  if (own === "wrap_up" || own === "bot_express") return true;
  return isPlanToolName(name) && !isPlanLikeItem(item);
}

/** The conversation without what is shown elsewhere; the same list when that is nothing. */
export function withoutBookkeeping(items: ChatItem[]): ChatItem[] {
  const hidden = (it: ChatItem) => it.kind === "nextstep" || isBookkeepingCall(it);
  return items.some(hidden) ? items.filter((it) => !hidden(it)) : items;
}

/**
 * The question the last turn ended on. Offered until the next message, however
 * the user answers, and not while the agent is still at work.
 */
export function currentNextStep(items: ChatItem[], busy: boolean): ChatItem | null {
  if (busy) return null;
  for (let i = items.length - 1; i >= 0 && items[i].kind !== "user"; i--) {
    if (items[i].kind === "nextstep" && items[i].text?.trim()) return items[i];
  }
  return null;
}
