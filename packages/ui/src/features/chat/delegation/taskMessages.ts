import { appToolName } from "../../prompt/invocations.ts";
import type { ChatItem } from "../types.ts";

// Work one session hands another: the task as it reaches the agent it was given
// to, and what comes back. Both arrive as messages nobody typed. The app writes
// them in internal/delegation; keep the two in step.

export type TaskMessage = { fromName: string; fromSessionId: string; body: string };

/** "held up": stopped by something it gets past on its own, in time. */
export type TaskOutcome = "done" | "failed" | "stopped" | "held up";

export type TaskReport = { what: TaskOutcome; title: string; sessionId: string; body: string };

const TASK_MARKER = /^\[Task from session · (.+) · id (\S+)\]\n/;
const TASK_CLOSING = /\n*\(From another agent session, not the user\. [^\n]*\)$/;
const REPORT_MARKER = /^\[Delegated task (done|failed|stopped|held up) · (.+) · id (\S+)\]\n/;
const REPORT_CLOSING = /\n*\(From the app, about work you delegated\. Not the user\.\)$/;

const bodyOf = (text: string, marker: string, closing: RegExp) =>
  text.slice(marker.length).trim().replace(closing, "").trim();

export function parseTaskMessage(text: string): TaskMessage | null {
  const m = TASK_MARKER.exec(text);
  return m && { fromName: m[1], fromSessionId: m[2], body: bodyOf(text, m[0], TASK_CLOSING) };
}

export function parseTaskReport(text: string): TaskReport | null {
  const m = REPORT_MARKER.exec(text);
  return m && { what: m[1] as TaskOutcome, title: m[2], sessionId: m[3], body: bodyOf(text, m[0], REPORT_CLOSING) };
}

const STARTS_SESSION: ReadonlySet<string> = new Set(["delegate_task", "spawn_session"]);

/** A call that started another session, which shows as that session rather than as a step. */
export function startsSession(item: ChatItem): boolean {
  const name = item.name || "";
  return item.kind === "tool" && STARTS_SESSION.has(appToolName(name) ?? name);
}

/** The session such a call started, from what it returned. */
export function startedSessionId(result: string | undefined): string | null {
  return /"(?:taskId|sessionId)":\s*"([A-Za-z0-9_-]+)"/.exec(result ?? "")?.[1] ?? null;
}
