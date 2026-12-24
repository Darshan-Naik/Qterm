import type { InvocationKind, NamedItem } from "./invocations.ts";
import { baseName, rankCommands, rankPaths, type RankedCommand } from "./promptMatch.ts";

/** One row of the menu: a command to run, or a file or server to mention. */
export type PromptMenuItem = {
  key: string;
  label: string;
  /** Shown after the label in the same face (a command's arguments). */
  hint?: string;
  detail?: string;
  /** What it is, when it isn't a file. */
  kind?: InvocationKind;
  /** Goes in place of what was typed. */
  insert: string;
  /** Done on pick instead, for a command the app carries out there and then. */
  run?: () => void;
};

export type PromptCommand = RankedCommand & {
  skill?: boolean;
  /** Handled by the app, not the agent. */
  app?: boolean;
  run?: () => void;
};

const MAX_SERVERS = 12;
/** How many servers "@" shows ahead of the files before a name is typed. */
const SERVERS_AHEAD_OF_FILES = 5;

function serverItems(typed: string, sigil: "/" | "@", servers: readonly NamedItem[]): PromptMenuItem[] {
  const q = typed.toLowerCase();
  const all = "mcp:".startsWith(q);
  const name = q.startsWith("mcp:") ? q.slice(4) : q;
  return servers
    .filter((s) => all || s.name.toLowerCase().includes(name))
    .slice(0, MAX_SERVERS)
    .map((s) => ({
      key: `mcp:${s.name}`,
      label: `${sigil}mcp:${s.name}`,
      kind: "mcp",
      detail: s.description || "MCP server",
      insert: `${sigil}mcp:${s.name} `,
    }));
}

/** What "/" offers: commands and skills, with servers once a name is being typed. */
export function commandMenuItems(
  typed: string,
  commands: readonly PromptCommand[],
  servers: readonly NamedItem[]
): PromptMenuItem[] {
  const forServers = typed.toLowerCase().startsWith("mcp");
  const matches = rankCommands(typed, commands).map((c): PromptMenuItem => {
    const name = c.name.replace(/^\//, "");
    return {
      key: name,
      label: `/${name}`,
      hint: c.argumentHint || undefined,
      detail: c.description,
      kind: c.app ? undefined : c.skill ? "skill" : "command",
      insert: `/${name} `,
      run: c.run,
    };
  });
  const found = typed ? serverItems(typed, "/", servers) : [];
  return forServers ? [...found, ...matches] : [...matches, ...found];
}

/** What "@" offers: a few servers, then the project's files. */
export function mentionMenuItems(
  typed: string,
  files: readonly string[],
  servers: readonly NamedItem[]
): PromptMenuItem[] {
  const forServers = typed.toLowerCase().startsWith("mcp:");
  const found = serverItems(typed, "@", servers);
  if (forServers) return found;
  return [
    ...found.slice(0, SERVERS_AHEAD_OF_FILES),
    ...rankPaths(typed, files).map((path) => ({
      key: path,
      label: baseName(path),
      detail: path,
      insert: `@${path} `,
    })),
  ];
}
