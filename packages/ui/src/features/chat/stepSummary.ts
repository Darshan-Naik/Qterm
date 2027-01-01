import { appToolName } from "../prompt/invocations.ts";
import { ownToolWords } from "./ownTools.ts";
import { filePathOf } from "./toolInput.ts";
import { isDeclined } from "./toolCalls.ts";
import { isShellTool, toolWords } from "./toolLook.ts";
import { isBookkeepingCall } from "./turnCalls.ts";
import type { ChatFix, ChatItem } from "./types.ts";

type StepGroup =
  | "read"
  | "edit"
  | "command"
  | "search"
  | "web"
  | "agent"
  | "skill"
  | "question"
  | "plan"
  | "other";

const STEP_GROUP: Record<string, StepGroup> = {
  Read: "read",
  Edit: "edit",
  MultiEdit: "edit",
  Write: "edit",
  NotebookEdit: "edit",
  Bash: "command",
  PowerShell: "command",
  Monitor: "command",
  Grep: "search",
  Glob: "search",
  WebFetch: "web",
  WebSearch: "web",
  Agent: "agent",
  Task: "agent",
  Skill: "skill",
  AskUserQuestion: "question",
  EnterPlanMode: "plan",
  ExitPlanMode: "plan",
};

const groupOf = (name: string | undefined): StepGroup =>
  STEP_GROUP[name || ""] ?? (isShellTool(name) ? "command" : "other");

type Phrases = Record<StepGroup, [one: string, many: (n: number) => string]>;

const DONE: Phrases = {
  read: ["read a file", (n) => `read ${n} files`],
  edit: ["edited a file", (n) => `edited ${n} files`],
  command: ["ran a command", (n) => `ran ${n} commands`],
  search: ["searched the code", (n) => `ran ${n} searches`],
  web: ["looked something up", (n) => `looked up ${n} things`],
  agent: ["ran an agent", (n) => `ran ${n} agents`],
  skill: ["ran a skill", (n) => `ran ${n} skills`],
  question: ["asked a question", (n) => `asked ${n} questions`],
  plan: ["updated the plan", (n) => `updated the plan ${n} times`],
  other: ["used a tool", (n) => `used ${n} tools`],
};

const FAILED: Phrases = {
  read: ["1 read failed", (n) => `${n} reads failed`],
  edit: ["1 edit failed", (n) => `${n} edits failed`],
  command: ["1 command failed", (n) => `${n} commands failed`],
  search: ["1 search failed", (n) => `${n} searches failed`],
  web: ["1 lookup failed", (n) => `${n} lookups failed`],
  agent: ["1 agent failed", (n) => `${n} agents failed`],
  skill: ["1 skill failed", (n) => `${n} skills failed`],
  question: ["1 question failed", (n) => `${n} questions failed`],
  plan: ["plan failed", () => "plan failed"],
  other: ["1 tool failed", (n) => `${n} tools failed`],
};

/** What the user said no to: none of it ran. */
const DECLINED: Phrases = {
  read: ["declined a read", (n) => `declined ${n} reads`],
  edit: ["declined an edit", (n) => `declined ${n} edits`],
  command: ["declined a command", (n) => `declined ${n} commands`],
  search: ["declined a search", (n) => `declined ${n} searches`],
  web: ["declined a lookup", (n) => `declined ${n} lookups`],
  agent: ["declined an agent", (n) => `declined ${n} agents`],
  skill: ["declined a skill", (n) => `declined ${n} skills`],
  question: ["dismissed a question", (n) => `dismissed ${n} questions`],
  plan: ["declined the plan", () => "declined the plan"],
  other: ["declined a tool", (n) => `declined ${n} tools`],
};

const RUNNING: Phrases = {
  read: ["reading a file", (n) => `reading ${n} files`],
  edit: ["editing a file", (n) => `editing ${n} files`],
  command: ["running a command", (n) => `running ${n} commands`],
  search: ["searching the code", (n) => `running ${n} searches`],
  web: ["looking something up", (n) => `looking up ${n} things`],
  agent: ["running an agent", (n) => `running ${n} agents`],
  skill: ["running a skill", (n) => `running ${n} skills`],
  question: ["asking a question", (n) => `asking ${n} questions`],
  plan: ["planning", () => "planning"],
  other: ["using a tool", (n) => `using ${n} tools`],
};

const WAITING: Phrases = {
  read: ["wants to read a file", (n) => `wants to read ${n} files`],
  edit: ["wants to edit a file", (n) => `wants to edit ${n} files`],
  command: ["wants to run a command", (n) => `wants to run ${n} commands`],
  search: ["wants to search the code", (n) => `wants to run ${n} searches`],
  web: ["wants to look something up", (n) => `wants to look up ${n} things`],
  agent: ["wants to run an agent", (n) => `wants to run ${n} agents`],
  skill: ["wants to run a skill", (n) => `wants to run ${n} skills`],
  question: ["waiting for an answer", (n) => `waiting on ${n} questions`],
  plan: ["waiting on plan approval", () => "waiting on plan approval"],
  other: ["wants to use a tool", (n) => `wants to use ${n} tools`],
};

/** How they are told, in this order: what is over first, what is still to come last. */
const TOLD = [DONE, FAILED, DECLINED, RUNNING, WAITING];

function phrasesOf(item: ChatItem, waiting: ReadonlySet<string>): Phrases {
  if (item.status === "running") return waiting.has(item.id) ? WAITING : RUNNING;
  if (isDeclined(item)) return DECLINED;
  return item.status === "error" ? FAILED : DONE;
}

const NOTHING: ReadonlySet<string> = new Set();

/**
 * What a run of steps amounts to, in a line: "Read 3 files, running a command".
 * `waiting` are the calls held on a request to the user.
 */
export function summarizeSteps(items: ChatItem[], waiting: ReadonlySet<string> = NOTHING): string {
  const counts = new Map(TOLD.map((phrases) => [phrases, new Map<StepGroup, number>()]));
  let thoughts = 0;
  for (const item of items) {
    if (item.kind === "thinking") thoughts += 1;
    if (item.kind !== "tool") continue;
    const count = counts.get(phrasesOf(item, waiting));
    const group = groupOf(item.name);
    count?.set(group, (count.get(group) ?? 0) + 1);
  }
  const parts = [...counts].flatMap(([phrases, count]) =>
    [...count].map(([group, n]) => (n === 1 ? phrases[group][0] : phrases[group][1](n)))
  );
  if (parts.length === 0) return thoughts > 1 ? `${thoughts} thoughts` : "Thought";
  const text = parts.join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The ways out offered by the failed steps among `items`, each once. */
export function fixesIn(items: ChatItem[]): ChatFix[] {
  const seen = new Set<string>();
  const out: ChatFix[] = [];
  for (const item of items) {
    if (item.kind !== "tool" || item.status !== "error") continue;
    for (const fix of item.fixes ?? []) {
      const key = `${fix.kind}:${fix.server ?? ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(fix);
    }
  }
  return out;
}

function baseName(path: string): string {
  return path.split("/").pop() || path;
}

/**
 * What the agent is doing this moment, from the step still running:
 * "Reading app.ts", "Running skill /lint", "Using create issue". Null when
 * the step has nothing more to say than that the agent is working.
 */
export function liveActivity(item: ChatItem | undefined): string | null {
  if (!item) return null;
  if (item.kind === "thinking") return "Thinking";
  if (item.kind === "notice") {
    return item.streaming && item.id.startsWith("compact:") ? "Compacting context" : null;
  }
  if (item.kind !== "tool" || item.status !== "running") return null;
  // Not a step, so nothing to announce.
  if (isBookkeepingCall(item)) return null;
  const name = item.name || "";
  const path = filePathOf(item.input);
  const file = path ? ` ${baseName(path)}` : " a file";
  switch (groupOf(name)) {
    case "read":
      return `Reading${file}`;
    case "edit":
      return `Editing${file}`;
    case "command":
      return "Running a command";
    case "search":
      return "Searching the code";
    case "web":
      return "Looking something up";
    case "agent":
      return "Running an agent";
    case "skill": {
      const skill = (item.input as { skill?: unknown } | undefined)?.skill;
      return typeof skill === "string" && skill ? `Running skill /${skill}` : "Running a skill";
    }
    case "question":
      return "Asking a question";
    case "plan":
      return "Planning";
  }
  if (!name) return "Using a tool";
  // The app's own tools have words of their own.
  const own = appToolName(name);
  return (own && ownToolWords(own, item.input, true)) || `Using ${toolWords(name).toLowerCase()}`;
}
