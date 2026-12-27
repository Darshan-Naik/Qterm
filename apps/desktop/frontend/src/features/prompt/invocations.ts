/** What a prompt calls by name: an agent command or skill, or an MCP server. */
export type InvocationKind = "skill" | "command" | "mcp";

export type Invocation = {
  kind: InvocationKind;
  /** As written, sigil included. */
  raw: string;
  label: string;
  description?: string;
  start: number;
  end: number;
};

export type NamedItem = { name: string; description?: string };

/** The names a prompt may use, by lowercase name. */
export type PromptNames = {
  commands: ReadonlyMap<string, NamedItem & { skill?: boolean }>;
  servers: ReadonlyMap<string, NamedItem>;
};

/** `mcp__server__tool_name`, the way agents name a connected tool. */
export function parseMcpToolName(name: string | undefined): { server: string; tool: string } | null {
  const match = /^mcp__(.+?)__(.+)$/.exec(name ?? "");
  return match ? { server: match[1], tool: match[2] } : null;
}

/** The app's own tool a call went to ("wrap_up"), or null for anyone else's. */
export function appToolName(name: string | undefined): string | null {
  return /^mcp__.*qterm.*__(.+)$/.exec(name ?? "")?.[1] ?? null;
}

/** "server" or "server · tool name". */
export function mcpLabel(server: string, tool?: string): string {
  return tool ? `${server} · ${tool.replace(/[_-]+/g, " ").trim()}` : server;
}

const NAME = "[A-Za-z0-9][A-Za-z0-9._:-]*";

/** `/mcp:server`, `@mcp:server/tool`, `mcp__server__tool`: a server named outright. */
export const MCP_MENTION = `(?:[/@]mcp:[A-Za-z0-9._-]+(?:/[A-Za-z0-9._-]+)?|mcp__[A-Za-z0-9._-]+__[A-Za-z0-9._-]+)`;

const TOKEN_RE = new RegExp(`(^|\\s)(${MCP_MENTION}|[/$@]${NAME})(?=$|[\\s.,;:!?)\\]])`, "g");

/** Reads one server mention; null for anything else. */
export function readMcpMention(raw: string): { server: string; label: string } | null {
  const prefixed = /^[/@]mcp:([^/]+)(?:\/(.+))?$/.exec(raw);
  if (prefixed) return { server: prefixed[1], label: mcpLabel(prefixed[1], prefixed[2]) };
  const tool = parseMcpToolName(raw);
  return tool ? { server: tool.server, label: mcpLabel(tool.server, tool.tool) } : null;
}

/** Reads `/name`, `$name` or `/skill:name`. The last names a skill outright. */
export function readCommandMention(raw: string): { name: string; skill: boolean } {
  const outright = /^\/skill:(.+)$/.exec(raw);
  return outright ? { name: outright[1], skill: true } : { name: raw.slice(1), skill: false };
}

const trimPunctuation = (token: string) => token.replace(/[.,;:!?]+$/, "");

/**
 * The names a draft calls. Only those the agent has: "/tmp" or "$HOME" in a
 * sentence is just text. One written with its `mcp:` or `skill:` prefix always counts.
 */
export function parseInvocations(text: string, names: PromptNames): Invocation[] {
  const out: Invocation[] = [];
  for (const match of text.matchAll(TOKEN_RE)) {
    const raw = trimPunctuation(match[2]);
    const start = match.index + match[1].length;
    const at = { raw, start, end: start + raw.length };
    const mention = readMcpMention(raw);
    if (mention) {
      out.push({
        ...at,
        kind: "mcp",
        label: mention.label,
        description: names.servers.get(mention.server.toLowerCase())?.description,
      });
      continue;
    }
    const name = raw.slice(1).toLowerCase();
    if (raw[0] === "@") {
      const server = names.servers.get(name);
      if (server) out.push({ ...at, kind: "mcp", label: server.name, description: server.description });
      continue;
    }
    const written = readCommandMention(raw);
    const command = names.commands.get(name) ?? names.commands.get(written.name.toLowerCase());
    if (!command && !written.skill) continue;
    out.push({
      ...at,
      kind: written.skill || command?.skill ? "skill" : "command",
      label: command?.name ?? written.name,
      description: command?.description,
    });
  }
  return out;
}

/** Takes one name out of a draft without leaving a double space behind. */
export function removeInvocation(draft: string, { start, end }: Pick<Invocation, "start" | "end">): string {
  const before = draft.slice(0, start);
  const after = draft.slice(end);
  if (after.startsWith(" ") && (!before || /\s$/.test(before))) return before + after.slice(1);
  if (!after && before.endsWith(" ")) return before.slice(0, -1);
  return before + after;
}
