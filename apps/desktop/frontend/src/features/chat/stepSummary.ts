import { isPlanToolName } from "./planSteps.ts";
import { filePathOf } from "./toolInput.ts";
import { connectedToolName, isShellTool } from "./toolLook.ts";
import type { ChatFix, ChatItem } from "./types.ts";

type StepGroup = "read" | "edit" | "command" | "search" | "web" | "agent" | "skill" | "other";

const STEP_GROUP: Record<string, StepGroup> = {
  Read: "read",
  Edit: "edit",
  MultiEdit: "edit",
  Write: "edit",
  NotebookEdit: "edit",
  Bash: "command",
  Grep: "search",
  Glob: "search",
  WebFetch: "web",
  WebSearch: "web",
  Agent: "agent",
  Task: "agent",
  Skill: "skill",
};

const STEP_PHRASE: Record<StepGroup, (n: number) => string> = {
  read: (n) => (n === 1 ? "read a file" : `read ${n} files`),
  edit: (n) => (n === 1 ? "edited a file" : `edited ${n} files`),
  command: (n) => (n === 1 ? "ran a command" : `ran ${n} commands`),
  search: (n) => (n === 1 ? "searched the code" : `ran ${n} searches`),
  web: (n) => (n === 1 ? "looked something up" : `looked up ${n} things`),
  agent: (n) => (n === 1 ? "ran an agent" : `ran ${n} agents`),
  skill: (n) => (n === 1 ? "ran a skill" : `ran ${n} skills`),
  other: (n) => (n === 1 ? "used a tool" : `used ${n} tools`),
};

/** What a run of steps amounted to, in a line: "Read 3 files, ran a command". */
export function summarizeSteps(items: ChatItem[]): string {
  const counts = new Map<StepGroup, number>();
  let thoughts = 0;
  for (const item of items) {
    if (item.kind === "thinking") {
      thoughts += 1;
      continue;
    }
    if (item.kind !== "tool") continue;
    const group = STEP_GROUP[item.name || ""] ?? "other";
    counts.set(group, (counts.get(group) ?? 0) + 1);
  }
  if (counts.size === 0) return thoughts > 1 ? `${thoughts} thoughts` : "Thought";
  const text = [...counts].map(([group, n]) => STEP_PHRASE[group](n)).join(", ");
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
  // Updating the checklist is bookkeeping, not something to announce.
  if (isPlanToolName(item.name) || item.name === "wrap_up" || item.name?.endsWith("__wrap_up")) return null;
  const name = item.name || "";
  const path = filePathOf(item.input);
  const file = path ? ` ${baseName(path)}` : " a file";
  switch (STEP_GROUP[name]) {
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
  }
  if (isShellTool(name)) return "Running a command";
  return `Using ${name ? connectedToolName(name) : "a tool"}`;
}
