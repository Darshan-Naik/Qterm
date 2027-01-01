import {
  Bot,
  FileText,
  Globe,
  ListChecks,
  MessagesSquare,
  PencilLine,
  Plug,
  Search,
  Sparkles,
  SquareTerminal,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { CHIP_LOOK } from "../prompt/chipLook.ts";
import { appToolName, parseMcpToolName } from "../prompt/invocations.ts";
import { ownToolWords } from "./ownTools.ts";
import { asRecord } from "./toolInput.ts";

/** Where a call stands, for its words. */
export type ToolPhase = "running" | "waiting" | "done" | "failed" | "declined";

// How a call reads in the timeline: under way, over or failed, so a run of calls
// scans as "Read x, Edited y, Running z" and none claims to have run before it has.
type Look = { done: string; running: string; failed: string; waiting?: string; Icon: LucideIcon; tone?: string };

const EDIT: Look = { done: "Edited", running: "Editing", failed: "Failed to edit", Icon: PencilLine };
const COMMAND: Look = { done: "Ran", running: "Running", failed: "Command failed", Icon: SquareTerminal };
const SEARCH: Look = { done: "Searched", running: "Searching", failed: "Search failed", Icon: Search };
const DELEGATE: Look = { done: "Delegated", running: "Delegating", failed: "Delegation failed", Icon: Bot };

const TOOL_LOOK: Record<string, Look> = {
  Read: { done: "Read", running: "Reading", failed: "Failed to read", Icon: FileText },
  Edit: EDIT,
  MultiEdit: EDIT,
  NotebookEdit: EDIT,
  Write: { done: "Wrote", running: "Writing", failed: "Failed to write", Icon: PencilLine },
  Bash: COMMAND,
  PowerShell: COMMAND,
  Monitor: { done: "Monitored", running: "Monitoring", failed: "Failed to monitor", Icon: SquareTerminal },
  Grep: SEARCH,
  Glob: SEARCH,
  WebFetch: { done: "Fetched", running: "Fetching", failed: "Failed to fetch", Icon: Globe },
  WebSearch: { done: "Searched the web", running: "Searching the web", failed: "Web search failed", Icon: Globe },
  Agent: DELEGATE,
  Task: DELEGATE,
  Skill: { done: "Used skill", running: "Running skill", failed: "Skill failed", Icon: Sparkles, tone: CHIP_LOOK.skill.tone },
  TodoWrite: { done: "Updated tasks", running: "Updating tasks", failed: "Failed to update tasks", Icon: ListChecks },
  AskUserQuestion: {
    done: "Asked a question",
    running: "Asking a question",
    failed: "Question failed",
    waiting: "Waiting for an answer",
    Icon: MessagesSquare,
  },
  EnterPlanMode: { done: "Entered plan mode", running: "Entering plan mode", failed: "Plan failed", Icon: ListChecks },
  ExitPlanMode: {
    done: "Proposed a plan",
    running: "Proposing a plan",
    failed: "Plan failed",
    waiting: "Waiting on plan approval",
    Icon: ListChecks,
  },
};

/** The request below says what is asked for, so the step doesn't say it again. */
const WAITING = "Waiting for you";

/**
 * A tool's own name read as words: "mcp__server__bot_dispatch" is "Bot dispatch",
 * "getPRStatus" is "Get PR status". The server says where it came from, not what
 * was done.
 */
export function toolWords(name: string): string {
  const words = (parseMcpToolName(name)?.tool ?? name)
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((word) => (/^[A-Z]{2,}$/.test(word) ? word : word.toLowerCase()))
    .join(" ");
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : name;
}

/** How a call reads: its words for where it stands, and its icon. */
export function toolLook(
  name: string | undefined,
  phase: ToolPhase,
  input?: unknown
): { verb: string; Icon: LucideIcon; tone?: string } {
  const known = TOOL_LOOK[name || ""];
  if (known) {
    return {
      verb: phase === "declined" ? "Declined" : phase === "waiting" ? (known.waiting ?? WAITING) : known[phase],
      Icon: known.Icon,
      tone: known.tone,
    };
  }
  const mcp = parseMcpToolName(name);
  const Icon = mcp ? Plug : Wrench;
  const tone = mcp ? CHIP_LOOK.mcp.tone : undefined;
  if (phase === "waiting") return { verb: WAITING, Icon, tone };
  const own = appToolName(name);
  const words = toolWords(name || "Tool");
  const verb =
    phase === "declined"
      ? `Declined ${words.toLowerCase()}`
      : phase === "failed"
        ? `${words} failed`
        : ((own && ownToolWords(own, input, phase === "running")) ?? words);
  return { verb: verb || words, Icon, tone };
}

/** The skill or MCP server a call went to, shown as a chip on its row. The app's own tools carry its badge instead. */
export function toolInvocation(name: string | undefined, input: unknown): { kind: "skill" | "mcp"; label: string } | null {
  if (appToolName(name)) return null;
  const mcp = parseMcpToolName(name);
  if (mcp) return { kind: "mcp", label: mcp.server };
  if (name !== "Skill") return null;
  const { skill, name: named } = asRecord(input);
  const label = [skill, named].find((v): v is string => typeof v === "string" && v.trim() !== "");
  return label ? { kind: "skill", label: label.trim() } : null;
}

export function isShellTool(name?: string): boolean {
  const n = (name || "").toLowerCase();
  return n === "bash" || n.includes("shell") || n.includes("bash");
}
