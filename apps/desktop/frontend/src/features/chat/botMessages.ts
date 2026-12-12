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

export type BotFollowKind = "finished a turn" | "needs input";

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

export type TeamFramedMessage = {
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
const FOLLOW_MARKER = /^\[Session (finished a turn|needs input) · (.+) · (.+) · id (\S+)\]\n/;

const SCHEDULED_MARKER = /^\[Scheduled run · (.+)\]\n/;
const SCHEDULED_NOTES = [
  "(Nobody is watching this run. If nothing needs the user, reply in one line. If something does, call the notify_user tool with a one-line summary, then give the details as short bullet points.)",
  "(Nobody is watching this run and it must not notify the user. Keep the reply short.)",
];

const TEAM_CLOSING = "(From a teammate, not the user.)";
const TEAM_MARKER = /^\[Team ([a-z-]+) · (.+)\]\n/;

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

export function parseTeamMessage(text: string): TeamFramedMessage | null {
  const match = TEAM_MARKER.exec(text);
  if (!match) return null;
  const body = stripSuffix(text.slice(match[0].length).trim(), TEAM_CLOSING);
  return {
    kind: match[1].trim(),
    from: match[2].trim(),
    body,
  };
}

export function isBotInternalMessage(text: string): boolean {
  return (
    parseBotJobMessage(text) !== null ||
    parseBotPeerMessage(text) !== null ||
    parseBotSessionMessage(text) !== null ||
    parseBotFollowMessage(text) !== null
  );
}
