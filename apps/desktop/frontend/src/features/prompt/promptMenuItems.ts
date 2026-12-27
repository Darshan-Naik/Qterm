import type { FuzzyKey, PathIndex } from "../../lib/fuzzy.ts";
import type { NamedItem } from "./invocations.ts";
import type { PromptPullRequest, PromptTags, TagAgent, TagModel, TagProject, TagSession } from "./promptSources.ts";
import { MAX_FILE_MATCHES, matchPullRequests, rankCommands, rankNamed, type RankedCommand } from "./promptMatch.ts";
import { agentReferenceId, formatReference, type ReferenceKind } from "./references.ts";
import type { PromptTokenKind } from "./tokens.ts";

/** One row of the menu: a command to run, or something to tag. */
export type PromptMenuItem = {
  key: string;
  label: string;
  /** Shown after the label in the same face (a command's arguments). */
  hint?: string;
  detail?: string;
  kind?: PromptTokenKind;
  /** What its icon is of: a file's path, an agent's id, a pull request's state. */
  iconOf?: string;
  /** The colour of the project it belongs to. */
  color?: string;
  /** Goes in place of what was typed; a space follows. */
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
/** How many servers "@" shows among the rest. */
const MAX_SERVERS_MENTIONED = 5;
/** Files ahead of everything else once something is typed: it is most often one. */
const FILES_FIRST = 5;
// Everything under "@" shares one list: a few of each, or more once the user
// has said which they mean ("@session:").
const MAX_NAMED = 4;
const MAX_NAMED_ASKED = 30;

function serverItems(typed: string, sigil: "/" | "@", servers: readonly NamedItem[], limit: number): PromptMenuItem[] {
  const q = typed.toLowerCase();
  const all = "mcp:".startsWith(q);
  const name = q.startsWith("mcp:") ? q.slice(4) : q;
  return servers
    .filter((s) => all || s.name.toLowerCase().includes(name))
    .slice(0, limit)
    .map((s) => ({
      key: `mcp:${s.name}`,
      label: `${sigil}mcp:${s.name}`,
      kind: "mcp",
      detail: s.description || "MCP server",
      insert: `${sigil}mcp:${s.name}`,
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
      insert: `/${name}`,
      run: c.run,
    };
  });
  const found = typed ? serverItems(typed, "/", servers, MAX_SERVERS) : [];
  return forServers ? [...found, ...matches] : [...matches, ...found];
}

// ── "@" ───────────────────────────────────────────────────────────────────

/** An agent on its default model, or on one of the models it offers. */
type AgentChoice = { agent: TagAgent; model?: TagModel };

const SESSION_KEYS: FuzzyKey<TagSession>[] = [{ text: (session) => session.name }];
const PROJECT_KEYS: FuzzyKey<TagProject>[] = [{ text: (project) => project.name }];
const AGENT_KEYS: FuzzyKey<AgentChoice>[] = [
  { text: ({ agent, model }) => (model ? `${agent.name} ${model.label}` : agent.name) },
  { text: ({ model }) => model?.label },
  { text: ({ model }) => model?.id, weight: 0.8 },
];

const agentChoices = new WeakMap<readonly TagAgent[], AgentChoice[]>();

/** Kept per list, so its search index is too. */
function choicesOf(agents: readonly TagAgent[]): AgentChoice[] {
  let all = agentChoices.get(agents);
  if (!all) {
    all = agents.flatMap((agent) => [{ agent }, ...agent.models.map((model) => ({ agent, model }))]);
    agentChoices.set(agents, all);
  }
  return all;
}

const ASKED = /^(session|project|agent):(.*)$/i;

function namedItems(typed: string, tags: PromptTags): Record<ReferenceKind, PromptMenuItem[]> {
  const asked = ASKED.exec(typed);
  const wanted = asked?.[1].toLowerCase();
  const find = <T,>(kind: ReferenceKind, items: readonly T[], keys: readonly FuzzyKey<T>[]): T[] =>
    wanted && wanted !== kind ? [] : rankNamed(asked ? asked[2] : typed, items, keys, asked ? MAX_NAMED_ASKED : MAX_NAMED);
  return {
    session: find("session", tags.sessions, SESSION_KEYS).map(({ id, name, where, color }) => ({
      key: `session:${id}`,
      label: name,
      insert: formatReference("session", id, name),
      kind: "session",
      color,
      detail: where,
    })),
    project: find("project", tags.projects, PROJECT_KEYS).map(({ id, name, path, color }) => ({
      key: `project:${id}`,
      label: name,
      insert: formatReference("project", id, name),
      kind: "project",
      color,
      detail: path,
    })),
    agent: find("agent", choicesOf(tags.agents), AGENT_KEYS).map(({ agent, model }) => {
      const title = model ? `${agent.name} · ${model.label}` : agent.name;
      return {
        key: `agent:${agent.adapterId}:${model?.id ?? ""}`,
        label: title,
        insert: formatReference("agent", agentReferenceId(agent.adapterId, model?.id), title),
        kind: "agent",
        iconOf: agent.adapterId,
        detail: model?.description || "Give work to this agent",
      };
    }),
  };
}

function fileItems(typed: string, search: PathIndex<string>): PromptMenuItem[] {
  if (/[\s:]/.test(typed)) return [];
  return search(typed, MAX_FILE_MATCHES).map(({ item: path }) => ({
    key: path,
    label: path.slice(path.lastIndexOf("/") + 1),
    detail: path,
    kind: "file",
    iconOf: path,
    insert: /\s/.test(path) ? `@"${path}"` : `@${path}`,
  }));
}

/**
 * What "@" offers. What is typed is most often a file; with nothing typed yet,
 * the rest are what the list is worth opening for.
 */
export function mentionMenuItems(
  typed: string,
  search: PathIndex<string>,
  servers: readonly NamedItem[],
  tags: PromptTags
): PromptMenuItem[] {
  if (typed.toLowerCase().startsWith("mcp:")) return serverItems(typed, "@", servers, MAX_SERVERS);
  const { session, project, agent } = namedItems(typed, tags);
  const mcp = ASKED.test(typed) ? [] : serverItems(typed, "@", servers, MAX_SERVERS_MENTIONED);
  const files = fileItems(typed, search);
  return typed
    ? [...files.slice(0, FILES_FIRST), ...agent, ...session, ...project, ...mcp, ...files.slice(FILES_FIRST)]
    : [...session, ...project, ...agent, ...mcp, ...files];
}

// ── "#" ───────────────────────────────────────────────────────────────────

export function pullRequestMenuItems(typed: string, prs: readonly PromptPullRequest[]): PromptMenuItem[] {
  return matchPullRequests(typed, prs).map((pr) => ({
    key: pr.url,
    label: `#${pr.number}`,
    insert: pr.url,
    kind: "pr",
    iconOf: pr.state,
    detail: `${pr.title} · ${pr.author}`,
  }));
}
