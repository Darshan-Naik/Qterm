import { TAG_LEAD, tagMatches, type TextSpan } from "./references.ts";

/** What a prompt calls by name: an agent command or skill, or an MCP server. */
export type InvocationKind = "skill" | "command" | "mcp";

export type Invocation = TextSpan & {
  kind: InvocationKind;
  label: string;
  description?: string;
};

export type NamedItem = { name: string; description?: string };

/** The names a prompt may use, by lowercase name. */
export type PromptNames = {
  commands: ReadonlyMap<string, NamedItem & { skill?: boolean }>;
  servers: ReadonlyMap<string, NamedItem>;
};

const nameKey = (name: string) => name.replace(/^\//, "").toLowerCase();

export function namesOf(
  commands: readonly (NamedItem & { skill?: boolean })[],
  servers: readonly NamedItem[] = []
): PromptNames {
  return {
    commands: new Map(commands.map((c) => [nameKey(c.name), { ...c, name: c.name.replace(/^\//, "") }])),
    servers: new Map(servers.map((s) => [nameKey(s.name), s])),
  };
}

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

// `/mcp:server`, `@mcp:server/tool`, `mcp__server__tool`: a server named outright.
const MCP_MENTION = `(?:[/@]mcp:[A-Za-z0-9._-]+(?:/[A-Za-z0-9._-]+)?|mcp__[A-Za-z0-9._-]+__[A-Za-z0-9._-]+)`;

const TOKEN_RE = new RegExp(`${TAG_LEAD}(${MCP_MENTION}|[/$@]${NAME})(?=$|[\\s.,;:!?)\\]}"'])`, "g");

/** Reads one server mention; null for anything else. */
function readMcpMention(raw: string): { server: string; label: string } | null {
  const prefixed = /^[/@]mcp:([^/]+)(?:\/(.+))?$/.exec(raw);
  if (prefixed) return { server: prefixed[1], label: mcpLabel(prefixed[1], prefixed[2]) };
  const tool = parseMcpToolName(raw);
  return tool ? { server: tool.server, label: mcpLabel(tool.server, tool.tool) } : null;
}

/** Reads `/name`, `$name` or `/skill:name`. The last names a skill outright. */
function readCommandMention(raw: string): { name: string; skill: boolean } {
  const outright = /^\/skill:(.+)$/.exec(raw);
  return outright ? { name: outright[1], skill: true } : { name: raw.slice(1), skill: false };
}

const trimPunctuation = (token: string) => token.replace(/[.,;:!?]+$/, "");

/**
 * The names a text calls. In a draft only those the agent has: "/tmp" or
 * "$HOME" in a sentence is just text. One written with its `mcp:` or `skill:`
 * prefix always counts. In a message that was `sent` any "/word" and "$word"
 * does too, as what it called may be gone since.
 */
export function parseInvocations(text: string, names: PromptNames, sent = false): Invocation[] {
  const out: Invocation[] = [];
  for (const { match, span } of tagMatches(text, TOKEN_RE)) {
    const raw = trimPunctuation(match[2]);
    const at = { raw, start: span.start, end: span.start + raw.length };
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
    if (!command && !written.skill && !(sent && /^[a-z]/i.test(name))) continue;
    out.push({
      ...at,
      kind: written.skill || command?.skill || (!command && raw[0] === "$") ? "skill" : "command",
      label: command?.name ?? written.name,
      description: command?.description,
    });
  }
  return out;
}
