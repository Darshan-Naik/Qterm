import {
  Bot,
  FileText,
  Globe,
  ListChecks,
  PencilLine,
  Plug,
  Search,
  Sparkles,
  SquareTerminal,
  Wrench,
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
  TodoWrite: { verb: "Updated tasks", Icon: ListChecks },
  Skill: { verb: "Used skill", Icon: Sparkles },
};

/** "mcp__server__tool_name" reads as "tool name". */
export function connectedToolName(name: string): string {
  const parts = name.split("__");
  const last = parts.length > 2 ? parts.slice(2).join("__") : name;
  return last.replace(/_/g, " ");
}

export function toolLook(name?: string): { verb: string; Icon: LucideIcon } {
  const n = name || "Tool";
  if (n.startsWith("mcp__")) return { verb: connectedToolName(n), Icon: Plug };
  return TOOL_LOOK[n] ?? { verb: connectedToolName(n), Icon: Wrench };
}

export function isShellTool(name?: string): boolean {
  const n = (name || "").toLowerCase();
  return n === "bash" || n.includes("shell") || n.includes("bash");
}
