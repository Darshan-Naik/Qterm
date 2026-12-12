import type { ChatItem } from "./types";

/** An error-toned notice: tone "error", or status "error" from agents that set that instead. */
export function isErrorNotice(item: ChatItem): boolean {
  return item.kind === "notice" && (item.tone === "error" || item.status === "error");
}
