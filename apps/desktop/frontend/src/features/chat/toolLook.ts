import { parseMcpToolName } from "../prompt/invocations.ts";
import {
  Bot,
  FileText,
  Globe,
  ListChecks,
  PencilLine,
  Search,
  SquareTerminal,
  Wrench,
  Plug,
  Sparkles,
  type LucideIcon,
} from "lucide-react";

// How a call reads in the timeline: a past-tense verb and an icon, so a run of
// calls scans as "Read x, Edited y, Ran z" rather than as tool names.
const TOOL_LOOK: Record<string, { verb: string; Icon: LucideIcon }> = {
  Read: { verb: "Read", Icon: FileText },
  Edit: { verb: "Edited", Icon: PencilLine },
  MultiEdit: { verb: "Edited", Icon: PencilLine },
  NotebookEdit: { verb: "Edited", Icon: PencilLine },
  Write: { verb: "Wrote", Icon: PencilLine },
  Bash: { verb: "Ran", Icon: SquareTerminal },
  Grep: { verb: "Searched", Icon: Search },
  Glob: { verb: "Searched", Icon: Search },
  WebFetch: { verb: "Fetched", Icon: Globe },
  WebSearch: { verb: "Searched the web", Icon: Globe },
  Agent: { verb: "Delegated", Icon: Bot },
  Task: { verb: "Delegated", Icon: Bot },
  Skill: { verb: "Used skill", Icon: Sparkles },
  TodoWrite: { verb: "Updated tasks", Icon: ListChecks },
};

/** "mcp__server__tool_name" reads as "tool name". */
export function connectedToolName(name: string): string {
  const parts = name.split("__");
  const last = parts.length > 2 ? parts.slice(2).join("__") : name;
  return last.replace(/_/g, " ");
}

export function toolLook(name?: string): { verb: string; Icon: LucideIcon } {
  const n = name || "Tool";
  return TOOL_LOOK[n] ?? { verb: connectedToolName(n), Icon: parseMcpToolName(n) ? Plug : Wrench };
}

/** The skill or MCP server a call went to, shown as a chip on its row. */
export function toolInvocation(name: string | undefined, input: unknown): { kind: "skill" | "mcp"; label: string } | null {
  const mcp = parseMcpToolName(name);
  if (mcp) return { kind: "mcp", label: mcp.server };
  if (name !== "Skill" || !input || typeof input !== "object") return null;
  const { skill, name: named } = input as { skill?: unknown; name?: unknown };
  const label = [skill, named].find((v): v is string => typeof v === "string" && v.trim() !== "");
  return label ? { kind: "skill", label: label.trim() } : null;
}

export function isShellTool(name?: string): boolean {
  const n = (name || "").toLowerCase();
  return n === "bash" || n.includes("shell") || n.includes("bash");
}
