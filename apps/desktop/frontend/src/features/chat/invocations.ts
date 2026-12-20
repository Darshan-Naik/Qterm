import type { ChatCommand } from "./types";

// Skills and MCP servers named in a prompt or a tool call, so they can be
// drawn as chips rather than as raw text.

export type ChatInvocationKind = "skill" | "mcp";

export type ChatInvocation = {
  kind: ChatInvocationKind;
  /** The text as typed. */
  raw: string;
  label: string;
  name: string;
  server?: string;
  tool?: string;
  description?: string;
  start: number;
  end: number;
};

/** Commands the app runs itself: never a skill. */
const APP_ONLY_COMMANDS = new Set(["btw", "chrome"]);

/** `mcp__<server>__<tool>`, the usual name of an MCP tool, as server and tool. */
export function parseMcpToolName(toolName: string): { server: string; tool: string } | null {
  if (!toolName.startsWith("mcp__")) return null;
  const rest = toolName.slice("mcp__".length);
  const sep = rest.indexOf("__");
  if (sep <= 0) return null;
  const server = rest.slice(0, sep);
  const tool = rest.slice(sep + 2);
  if (!server || !tool) return null;
  return { server, tool };
}

// Each starts the text or follows whitespace (group 1), and ends the text or
// comes before whitespace or closing punctuation:
//   `/mcp:<server>[/<tool>]` or `@mcp:<server>[/<tool>]`
//   `mcp__<server>__<tool>`
//   `/skill:<name>` or `/<name>` (no further slashes, so `/usr/bin` is left alone)
//   `$<name>`
// Names never end on "." or ":", so a sentence's full stop stays out.
// No lookbehind: older WebKit can't parse it.
const ID = String.raw`[a-zA-Z0-9_-](?:[a-zA-Z0-9._-]*[a-zA-Z0-9_-])?`;
const NAME = String.raw`[a-zA-Z](?:[a-zA-Z0-9._:-]*[a-zA-Z0-9_-])?`;
const END = String.raw`(?=$|[\s.,;:!?)\]])`;
const INVOCATION_RE = new RegExp(
  String.raw`(^|\s)(?:(?:\/|@)mcp:(${ID})(?:\/(${ID}))?|mcp__(${ID})__(${ID})|\/skill:(${NAME})|\/(${NAME})|\$(${NAME}))` +
    END,
  "g"
);

const AT_SERVER_RE = new RegExp(String.raw`(^|\s)@(${ID})` + END, "g");

export type ParseInvocationsOptions = {
  commands?: readonly ChatCommand[];
  /** Connected MCP servers: a bare `@<server>` names one. */
  mcpServers?: ReadonlySet<string>;
};

const mcpLabel = (server: string, tool?: string) =>
  tool ? `${server} · ${tool.replace(/[_-]+/g, " ")}` : server;

/** The skills and MCP servers a text names, in order. */
export function parseChatInvocations(text: string, opts: ParseInvocationsOptions = {}): ChatInvocation[] {
  if (!text) return [];
  const commandMap = new Map<string, ChatCommand>();
  for (const cmd of opts.commands ?? []) {
    commandMap.set(cmd.name.replace(/^\//, "").toLowerCase(), cmd);
  }

  const results: ChatInvocation[] = [];
  for (const match of text.matchAll(INVOCATION_RE)) {
    const lead = match[1] || "";
    const start = (match.index ?? 0) + lead.length;
    const raw = match[0].slice(lead.length);
    const end = start + raw.length;
    const [, , prefixServer, prefixTool, dunderServer, dunderTool, explicitSkill, slashName, dollarName] = match;

    if (prefixServer) {
      results.push({
        kind: "mcp",
        raw,
        name: prefixTool ? `${prefixServer}/${prefixTool}` : prefixServer,
        server: prefixServer,
        tool: prefixTool || undefined,
        label: mcpLabel(prefixServer, prefixTool || undefined),
        start,
        end,
      });
      continue;
    }
    if (dunderServer && dunderTool) {
      results.push({
        kind: "mcp",
        raw,
        name: `${dunderServer}/${dunderTool}`,
        server: dunderServer,
        tool: dunderTool,
        label: mcpLabel(dunderServer, dunderTool),
        start,
        end,
      });
      continue;
    }

    const skillName = explicitSkill ?? slashName ?? dollarName;
    if (!skillName) continue;
    const lower = skillName.toLowerCase();
    if (slashName && APP_ONLY_COMMANDS.has(lower)) continue;
    results.push({
      kind: "skill",
      raw,
      name: skillName,
      label: skillName,
      description: commandMap.get(lower)?.description || undefined,
      start,
      end,
    });
  }

  if (opts.mcpServers && opts.mcpServers.size > 0) {
    for (const match of text.matchAll(AT_SERVER_RE)) {
      const server = match[2];
      if (!opts.mcpServers.has(server)) continue;
      const lead = match[1] || "";
      const start = (match.index ?? 0) + lead.length;
      const raw = match[0].slice(lead.length);
      const end = start + raw.length;
      if (results.some((r) => start < r.end && r.start < end)) continue;
      results.push({ kind: "mcp", raw, name: server, server, label: server, start, end });
    }
    results.sort((a, b) => a.start - b.start);
  }
  return results;
}

/** Takes one invocation out of a draft without leaving a double space. */
export function removeInvocationFromDraft(
  draft: string,
  inv: Pick<ChatInvocation, "start" | "end">
): string {
  const before = draft.slice(0, inv.start);
  const after = draft.slice(inv.end);
  if (before.endsWith(" ") && after.startsWith(" ")) return `${before}${after.slice(1)}`;
  if (!before && after.startsWith(" ")) return after.slice(1);
  if (before.endsWith(" ") && !after) return before.slice(0, -1);
  return `${before}${after}`;
}

/** The skill a `Skill` tool call used, if it says. */
export function skillOfToolCall(name: string | undefined, input: unknown): string | null {
  if (name !== "Skill" || !input || typeof input !== "object") return null;
  const args = input as Record<string, unknown>;
  const raw = args.skill ?? args.name;
  return typeof raw === "string" && raw.trim() ? raw.trim() : null;
}
