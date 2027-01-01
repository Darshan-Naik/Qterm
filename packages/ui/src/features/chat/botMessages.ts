import { parseTaskMessage, parseTaskReport } from "./delegation/taskMessages.ts";
import type { ChatItem } from "./types.ts";

export type BotJobMessageKind =
  | "done"
  | "failed"
  | "needs input"
  | "cancelled by the user"
  | "taken over by the user";

export type BotJobMessage = {
  what: BotJobMessageKind;
  title: string;
  projectName: string;
  jobId: string;
  body: string;
};

export type BotPeerMessage = {
  fromName: string;
  fromBotId: string;
  body: string;
};

export type BotSessionMessage = {
  fromName: string;
  fromSessionId: string;
  body: string;
};

export type BotFollowKind =
  | "finished a turn"
  | "needs input"
  | "taken over by the user"
  | "given back by the user"
  | "stopped by the user";

export type BotFollowMessage = {
  what: BotFollowKind;
  name: string;
  projectName: string;
  sessionId: string;
  body: string;
};

export type ScheduledRunMessage = {
  name: string;
  prompt: string;
};

export type OrchestratorFramedMessage = {
  kind: string;
  from: string;
  body: string;
};

const JOB_CLOSING = "(From your worker, not the user.)";
const JOB_MARKER =
  /^\[Job (done|failed|needs input|cancelled by the user|taken over by the user) · (.+) · (.+) · id (\S+)\]\n/;

const PEER_CLOSING = "(From another bot, not the user. Answer it with bot_tell.)";
const PEER_TO_SESSION_CLOSING = "(From a bot you asked, not the user.)";
const PEER_MARKER = /^\[From bot · (.+) · id (\S+)\]\n/;

const SESSION_CLOSING =
  "(From an agent session, not the user. Answer it with bot_answer_session.)";
const SESSION_MARKER = /^\[From session · (.+) · id (\S+)\]\n/;

const FOLLOW_CLOSING = "(From the app, about a session you follow. Not the user.)";
const FOLLOW_MARKER =
  /^\[Session (finished a turn|needs input|taken over by the user|given back by the user|stopped by the user) · (.+) · (.+) · id (\S+)\]\n/;

const SCHEDULED_MARKER = /^\[Scheduled run · (.+)\]\n/;
const BOT_SCHEDULED_NOTE =
  'Nobody is watching this run. If there is nothing new for the user, or you only started jobs, reply with only "\u2014", unless you were asked to say so.';
const SCHEDULED_NOTES = [
  "(Nobody is watching this run. If nothing needs the user, reply in one line. If something does, call the notify_user tool with a one-line summary, then give the details as short bullet points.)",
  "(Nobody is watching this run and it must not notify the user. Keep the reply short.)",
  `(${BOT_SCHEDULED_NOTE})`,
  `(${BOT_SCHEDULED_NOTE} If something can't wait, call the notify_user tool with it in one line, then reply.)`,
  `(${BOT_SCHEDULED_NOTE} It must not notify the user.)`,
];

const HAND_OVER_MARKER = "[Hand this over]\n";

const ORCHESTRATOR_CLOSING = "(From a teammate, not the user.)";
const ORCHESTRATOR_MARKER = /^\[Team ([a-z-]+) · (.+)\]\n/;

function stripSuffix(body: string, suffix: string): string {
  return body.endsWith(suffix) ? body.slice(0, -suffix.length).trim() : body;
}

export function parseBotJobMessage(text: string): BotJobMessage | null {
  const match = JOB_MARKER.exec(text);
  if (!match) return null;
  const body = stripSuffix(text.slice(match[0].length).trim(), JOB_CLOSING);
  return {
    what: match[1] as BotJobMessageKind,
    title: match[2].trim(),
    projectName: match[3].trim(),
    jobId: match[4],
    body,
  };
}

export function parseBotPeerMessage(text: string): BotPeerMessage | null {
  const match = PEER_MARKER.exec(text);
  if (!match) return null;
  let body = text.slice(match[0].length).trim();
  body = stripSuffix(body, PEER_CLOSING);
  body = stripSuffix(body, PEER_TO_SESSION_CLOSING);
  return {
    fromName: match[1].trim(),
    fromBotId: match[2],
    body,
  };
}

export function parseBotSessionMessage(text: string): BotSessionMessage | null {
  const match = SESSION_MARKER.exec(text);
  if (!match) return null;
  const body = stripSuffix(text.slice(match[0].length).trim(), SESSION_CLOSING);
  return {
    fromName: match[1].trim(),
    fromSessionId: match[2],
    body,
  };
}

export function parseBotFollowMessage(text: string): BotFollowMessage | null {
  const match = FOLLOW_MARKER.exec(text);
  if (!match) return null;
  const body = stripSuffix(text.slice(match[0].length).trim(), FOLLOW_CLOSING);
  return {
    what: match[1] as BotFollowKind,
    name: match[2].trim(),
    projectName: match[3].trim(),
    sessionId: match[4],
    body,
  };
}

export function parseScheduledPrompt(text: string): ScheduledRunMessage | null {
  const match = SCHEDULED_MARKER.exec(text);
  if (!match) return null;
  let prompt = text.slice(match[0].length).trim();
  for (const note of SCHEDULED_NOTES) {
    prompt = stripSuffix(prompt, note);
  }
  return {
    name: match[1].trim(),
    prompt,
  };
}

export function parseOrchestratorMessage(text: string): OrchestratorFramedMessage | null {
  const match = ORCHESTRATOR_MARKER.exec(text);
  if (!match) return null;
  const body = stripSuffix(text.slice(match[0].length).trim(), ORCHESTRATOR_CLOSING);
  return {
    kind: match[1].trim(),
    from: match[2].trim(),
    body,
  };
}

export function isBotInternalMessage(text: string): boolean {
  return (
    parseBotPeerMessage(text) !== null ||
    parseBotSessionMessage(text) !== null ||
    isBotJobNews(text)
  );
}

/** What the user wrote themselves, oldest first: not what the app or another agent sent in their place. */
export function typedMessages(items: ChatItem[]): string[] {
  const out: string[] = [];
  for (const it of items) {
    if (it.kind !== "user") continue;
    let text = typedText.get(it);
    if (text === undefined) typedText.set(it, (text = readTyped(it.text ?? "")));
    if (text) out.push(text);
  }
  return out;
}

// Asked again with every change to the conversation; a message never changes.
const typedText = new WeakMap<ChatItem, string>();

function readTyped(text: string): string {
  const sent =
    parseScheduledPrompt(text) ||
    parseOrchestratorMessage(text) ||
    parseTaskMessage(text) ||
    parseTaskReport(text) ||
    isBotInternalMessage(text);
  return sent ? "" : text.trim();
}

const WARNING_LINE = /^[*_\s]*\u26A0\uFE0F?\s*([^\n]+?)[*_\s]*(?:\n|$)/;

/**
 * Agents may open a reply with a warning when a connection is down
 * ("⚠️ Warning: …"). In a bot's chat that is a status, not something the bot
 * said, so it is taken off the reply and shown apart.
 */
export function splitBotReply(text: string): { warning: string | null; body: string } {
  const match = WARNING_LINE.exec(text);
  if (!match) return { warning: null, body: text.trim() };
  return {
    warning: match[1].replace(/^\**\s*warning:\s*/i, "").trim(),
    body: text.slice(match[0].length).trim(),
  };
}

/** A bot's reply that is treated as silence: an update that needed nothing from the user. */
export function isBotSilentReply(text: string | null | undefined): boolean {
  const { warning, body } = splitBotReply(text ?? "");
  // A warning with nothing after it is all the bot had to say.
  return (!warning || body !== "") && ["", "\u2014", "\u2013", "-", "."].includes(body);
}

/**
 * The part of those that is the bot's own bookkeeping: how its jobs and the
 * sessions it follows are getting on, and the app's word to it mid-turn. The
 * bot tells the user what matters of it.
 */
export function isBotJobNews(text: string): boolean {
  return (
    parseBotJobMessage(text) !== null || parseBotFollowMessage(text) !== null || text.startsWith(HAND_OVER_MARKER)
  );
}

/** The call a bot puts a mood on its face with: the face shows it, so it isn't listed as a step. */
export function isBotExpressTool(name: string | undefined): boolean {
  return name === "bot_express" || !!name?.endsWith("__bot_express");
}

/**
 * A bot's conversation as the user reads it. A turn the user started always
 * shows; one started by a worker's report, another bot or a followed session
 * only once the bot said something about it, and then without the report
 * itself. Returns `items` itself when nothing is hidden.
 */
export function hideQuietBotTurns(items: ChatItem[]): ChatItem[] {
  const out: ChatItem[] = [];
  for (let start = 0, end = 0; start < items.length; start = end) {
    end = start + 1;
    while (end < items.length && items[end].kind !== "user") end++;
    const head = items[start];
    const internal = head.kind === "user" && isBotInternalMessage(head.text || "");
    const said = (it: ChatItem) =>
      it.kind !== "tool" && it.kind !== "thinking" && !(it.kind === "assistant" && isBotSilentReply(it.text));
    if (internal && !items.slice(start + 1, end).some(said)) continue;
    for (let i = start; i < end; i++) {
      const it = items[i];
      if (i === start && internal && isBotJobNews(it.text || "")) continue;
      if (it.kind === "tool" && isBotExpressTool(it.name)) continue;
      out.push(it);
    }
  }
  return out.length === items.length ? items : out;
}

/**
 * What the floating chat shows: what the user said, what the bot said, and
 * whatever failed or is waiting for an answer. Steps, passing notices,
 * scheduled prompts and what others tell the bot are for the full view.
 */
export function showsInBotPopover(item: ChatItem): boolean {
  switch (item.kind) {
    case "user":
      return !isBotInternalMessage(item.text || "") && !parseScheduledPrompt(item.text || "");
    case "assistant":
      return !isBotSilentReply(item.text);
    case "notice":
      return item.tone === "error" || !!item.limit;
    case "report":
    case "error":
    case "recovery":
    case "permission":
    case "form":
      return true;
    default:
      return false;
  }
}
