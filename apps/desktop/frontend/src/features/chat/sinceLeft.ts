import { isDeclined } from "./toolCalls.ts";
import type { ChatApproval, ChatItem } from "./types.ts";

export type SinceLeft = {
  label: string;
  /** Something needs the user. */
  urgent: boolean;
  /** Where a click lands first. */
  target: "approval" | "error" | "bottom";
  errorItemId?: string;
};

const EDIT_TOOLS = new Set(["Edit", "MultiEdit", "Write", "NotebookEdit"]);
const COMMAND_TOOLS = new Set(["Bash", "PowerShell"]);

const counted = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * What came in while the reader was further up, in a few words, and where they
 * should go for it: what waits on them, then what went wrong, then the end.
 */
export function summarizeSinceLeft(
  added: readonly ChatItem[],
  approvals: readonly ChatApproval[],
  working: boolean,
  unread = 0
): SinceLeft {
  let edits = 0;
  let commands = 0;
  let replies = 0;
  let errorItemId: string | undefined;
  for (const item of added) {
    if (item.kind === "tool") {
      if (isDeclined(item)) continue;
      if (item.status === "error") errorItemId ??= item.id;
      else if (item.status !== "done") continue;
      else if (EDIT_TOOLS.has(item.name || "")) edits += 1;
      else if (COMMAND_TOOLS.has(item.name || "")) commands += 1;
    } else if (item.kind === "assistant" && item.text?.trim()) {
      replies += 1;
    } else if (item.kind === "error" || (item.kind === "notice" && item.tone === "error")) {
      errorItemId ??= item.id;
    }
  }

  const did = [edits ? counted(edits, "edit") : "", commands ? counted(commands, "command") : ""].filter(Boolean);
  if (approvals.length > 0) {
    const wait = approvals.some((a) => a.questions?.length)
      ? "waiting for an answer"
      : approvals.length === 1
        ? "waiting on an approval"
        : `waiting on ${approvals.length} approvals`;
    return { label: did.length ? `${did.join(", ")} · ${wait}` : sentence(wait), urgent: true, target: "approval" };
  }
  if (errorItemId) {
    const label = did.length ? `${did.join(", ")} · error needs attention` : "Error · jump to details";
    return { label, urgent: true, target: "error", errorItemId };
  }
  const calm = (label: string): SinceLeft => ({ label, urgent: false, target: "bottom" });
  if (unread > 0) return calm(`${unread} new`);
  if (did.length) return calm([...did, ...(replies ? ["new reply"] : [])].join(", "));
  if (replies) return calm(replies === 1 ? "New reply" : `${replies} new replies`);
  return calm(working ? "Jump to latest" : "Scroll to bottom");
}
