import type { ChatApproval } from "@/features/chat/types";
import { appToolName } from "../prompt/invocations.ts";

// Agents put a one-line title on a request, most of them built from its main
// argument, cut at some length. The request shows that argument whole, so the
// heading keeps only the words for what kind of thing is asked.

/** How much of an argument's start has to be in the title for it to be built from it. */
const PROBE = 24;

const SHELL_HEAD = /(^|: )(?:Run|Bash|PowerShell)$/;

/** The tool server a request goes to. `own` is the app itself. */
export type HeadingServer = { name: string; own: boolean };

/** "mcp__linear__create_issue" as linear's "create issue", the plugin it came with left out. */
function readTool(label: string): { label: string; server?: HeadingServer } {
  const m = /^(.*?: )?mcp__([\w.-]+?)__([\w.-]+)$/.exec(label);
  if (!m) return { label };
  const server = m[2].replace(/^plugin_[^_]+_/, "").replace(/^claude_ai_/, "") || m[2];
  const tool = m[3].replace(/[_-]+/g, " ");
  // Behind the name of the sub-agent asking it stays part of the words.
  if (m[1]) return { label: `${m[1]}${server} · ${tool}` };
  return { label: tool, server: { name: server, own: appToolName(label) !== null } };
}

function stringsOf(input: unknown): string[] {
  const args = input && typeof input === "object" && !Array.isArray(input) ? Object.values(input) : [];
  return args.flatMap((v) => (typeof v === "string" ? [v] : Array.isArray(v) ? v.filter((x) => typeof x === "string") : []));
}

/** What kind of thing is asked, the tool server it is asked of, and the sub-agent asking when a command's title names one. */
export function headingOf(approval: Pick<ChatApproval, "title" | "toolName" | "input">): {
  label: string;
  server?: HeadingServer;
  whose?: string;
} {
  const title = approval.title || approval.toolName || "Allow this";
  let head = title;
  let at = Infinity;
  for (const value of stringsOf(approval.input)) {
    const first = value.split("\n")[0];
    const probe = first.slice(0, PROBE);
    const found = probe ? title.indexOf(probe) : -1;
    if (found <= 0 || found >= at) continue;
    // The argument whole, its first line cut short, or a list that starts with it.
    const tail = title.slice(found).split("\n")[0].replace(/…$/, "");
    if (!first.startsWith(tail) && !tail.startsWith(`${first}, `)) continue;
    at = found;
    head = title.slice(0, found).replace(/[:\s]+$/, "");
  }
  const whose = /^(.+): (?:Run|Run a command|Bash)$/.exec(head)?.[1];
  return { ...readTool(head.replace(SHELL_HEAD, "$1Run a command")), ...(whose ? { whose } : {}) };
}
