import type { ChatChoices } from "../chat/chatChoices.ts";
import { readablePrompt } from "../prompt/readable.ts";

/** What the New tab starts. */
export type NewChatKind = "session" | "orchestrator" | "schedule" | "bot";

/** What the tab, and the title bar, call the New tab. */
export const NEW_CHAT_TITLES: Record<NewChatKind, string> = {
  session: "New session",
  orchestrator: "New orchestrator",
  schedule: "New schedule",
  bot: "New bot",
};

export function choiceKey(kind: NewChatKind, adapterId: string): string {
  return `${kind}:${adapterId}`;
}

/** The agent last picked for a session on this device, from whatever is stored. "" for none. */
export function storedSessionAgent(raw: unknown): string {
  const agents = raw && typeof raw === "object" ? (raw as { agents?: { session?: unknown } }).agents : undefined;
  return typeof agents?.session === "string" ? agents.session : "";
}

/**
 * What the mode, model and effort pickers start on. A schedule runs with
 * nobody there to answer, so it starts on Full access.
 */
export function startingChoices(kind: NewChatKind, defaults: ChatChoices): ChatChoices {
  return kind === "schedule" ? { ...defaults, permissionMode: "full-access" } : defaults;
}

/** The greeting's question, one picked at random each time the tab opens. */
export const NEW_CHAT_QUESTIONS = [
  "Where should we pick up?",
  "What are we building today?",
  "What's on your mind?",
  "What should we tackle first?",
  "Ready when you are. What's next?",
  "What can we ship today?",
  "Which bug are we squashing?",
  "What should we work on?",
  "Got something tricky?",
  "What's the plan?",
] as const;

export function pickQuestion(random = Math.random): string {
  return NEW_CHAT_QUESTIONS[Math.floor(random() * NEW_CHAT_QUESTIONS.length)] ?? NEW_CHAT_QUESTIONS[0];
}

export function firstName(fullName: string | null | undefined): string {
  return (fullName || "").trim().split(/\s+/)[0] ?? "";
}

/** A short name from the brief, for an orchestrator or schedule left unnamed. */
export function titleFromText(text: string, max = 48): string {
  const line = readablePrompt(text).split(/\r?\n/)[0]?.replace(/\s+/g, " ").trim() ?? "";
  if (line.length <= max) return line;
  const cut = line.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}
