import { sanitizeChatChoices, type ChatChoices } from "../chat/chatChoices.ts";

/** What the New tab starts. */
export type NewChatKind = "session" | "orchestrator" | "automation" | "bot";

export const NEW_CHAT_KINDS: readonly NewChatKind[] = ["session", "orchestrator", "automation", "bot"];

/** The New tab's last picks on this device. */
export type NewChatMemory = {
  kind: NewChatKind;
  /** Empty means the sidebar's active project. */
  projectId: string;
  agents: Partial<Record<NewChatKind, string>>;
  /** Mode, model and effort per kind and agent (see choiceKey). */
  choices: Record<string, ChatChoices>;
};

export const EMPTY_NEW_CHAT_MEMORY: NewChatMemory = {
  kind: "session",
  projectId: "",
  agents: {},
  choices: {},
};

export function isNewChatKind(value: unknown): value is NewChatKind {
  return typeof value === "string" && (NEW_CHAT_KINDS as readonly string[]).includes(value);
}

export function choiceKey(kind: NewChatKind, adapterId: string): string {
  return `${kind}:${adapterId}`;
}

/** Reads stored memory leniently: anything malformed is dropped, not thrown on. */
export function sanitizeNewChatMemory(raw: unknown): NewChatMemory {
  if (!raw || typeof raw !== "object") return EMPTY_NEW_CHAT_MEMORY;
  const r = raw as Record<string, unknown>;
  const agents: NewChatMemory["agents"] = {};
  if (r.agents && typeof r.agents === "object") {
    for (const [kind, id] of Object.entries(r.agents as Record<string, unknown>)) {
      if (isNewChatKind(kind) && typeof id === "string" && id) agents[kind] = id;
    }
  }
  const choices: NewChatMemory["choices"] = {};
  if (r.choices && typeof r.choices === "object") {
    for (const [key, value] of Object.entries(r.choices as Record<string, unknown>)) {
      const clean = sanitizeChatChoices(value);
      if (Object.keys(clean).length > 0) choices[key] = clean;
    }
  }
  return {
    kind: isNewChatKind(r.kind) ? r.kind : "session",
    projectId: typeof r.projectId === "string" ? r.projectId : "",
    agents,
    choices,
  };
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

/** A short name from the brief, for an orchestrator or automation left unnamed. */
export function titleFromText(text: string, max = 48): string {
  const line = text.trim().split(/\r?\n/)[0]?.replace(/\s+/g, " ").trim() ?? "";
  if (line.length <= max) return line;
  const cut = line.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}
