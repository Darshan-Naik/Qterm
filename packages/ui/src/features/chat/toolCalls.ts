import { asRecord } from "./toolInput.ts";
import type { ChatApproval, ChatItem } from "./types.ts";

// Which of the agent's calls a waiting request is about, and which ended because
// the user said no. A request that doesn't carry its call's id is paired with one
// by what they hold.

/** One spelling for a value, whatever order its keys came in. */
function canon(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canon).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canon(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

// What a call is of, for the agents that ask with the command or the file alone.
const SUBJECT_FIELDS = ["command", "file_path", "notebook_path", "path", "url", "query", "pattern"];

function subjectOf(input: unknown): string | null {
  const record = asRecord(input);
  for (const field of SUBJECT_FIELDS) {
    const value = record[field];
    if (typeof value === "string" && value) return `${field}\0${value}`;
  }
  return null;
}

/**
 * The running calls held on a request, by id. Another call of the same tool that
 * is already under way isn't one of them; only when nothing tells two apart are
 * both taken as waiting.
 */
export function waitingCallIds(
  asks: readonly Pick<ChatApproval, "itemId" | "toolName" | "input">[],
  items: readonly ChatItem[]
): string[] {
  if (asks.length === 0) return [];
  const running = items.filter((it) => it.kind === "tool" && it.status === "running");
  const taken = new Set<string>();
  for (const ask of asks) {
    if (ask.itemId && running.some((call) => call.id === ask.itemId)) {
      taken.add(ask.itemId);
      continue;
    }
    const open = running.filter((call) => call.name === ask.toolName && !taken.has(call.id));
    if (open.length > 1) {
      const whole = canon(ask.input);
      const subject = subjectOf(ask.input);
      const match =
        open.find((call) => canon(call.input) === whole) ??
        (subject ? open.find((call) => subjectOf(call.input) === subject) : undefined);
      if (match) {
        taken.add(match.id);
        continue;
      }
    }
    for (const call of open) taken.add(call.id);
  }
  return running.filter((call) => taken.has(call.id)).map((call) => call.id);
}

// What an agent keeps as a call's result when the user said no without a reason
// of their own: all a conversation read back has to tell it by.
const DECLINED_RESULT =
  /^(The user declined this action\.|The user wants to keep planning\.|The user doesn't want to proceed with this tool use\.)/;

/** The call didn't run because the user declined it: it didn't fail either. */
export function isDeclined(call: Pick<ChatItem, "status" | "declined" | "result">): boolean {
  if (call.status === "running") return false;
  return !!call.declined || (call.status === "error" && DECLINED_RESULT.test((call.result ?? "").trim()));
}
