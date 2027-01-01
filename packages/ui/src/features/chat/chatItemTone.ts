import type { ChatItem } from "./types";

export type NoticeTone = "info" | "warning" | "error";

/** A notice's tone: from `tone`, or status "error" from agents that set that instead. */
export function noticeTone(item: ChatItem): NoticeTone {
  if (item.kind === "error") return "error";
  const tone = (item.tone || "").toLowerCase();
  if (tone === "error" || item.status === "error") return "error";
  if (tone === "warning" || tone === "warn") return "warning";
  return "info";
}

/** An error-toned notice: tone "error", or status "error" from agents that set that instead. */
export function isErrorNotice(item: ChatItem): boolean {
  return item.kind === "notice" && noticeTone(item) === "error";
}
