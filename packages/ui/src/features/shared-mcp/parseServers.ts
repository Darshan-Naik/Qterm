import { splitArgs } from "../mcp/serverText.ts";
import type { McpServerType, ServerConfig } from "../mcp/types.ts";
import { readToml } from "./readToml.ts";
import { freeName, guessName } from "./serverNames.ts";

/** A server read from what was pasted, before it is added. */
export type ParsedServer = {
  name: string;
  config: ServerConfig;
  /** Keys it needs a value for, which what was pasted left out. */
  required: string[];
};

export type ParsedServers = {
  servers: ParsedServer[];
  /** What couldn't be read, and what to do about it. There may be servers beside it. */
  problem: string;
};

type Found = { name?: string; config: ServerConfig; required?: string[] };
type Read = { found: Found[]; problem?: string };
type Fields = Record<string, unknown>;

const problem = (text: string): Read => ({ found: [], problem: text });
const isFields = (v: unknown): v is Fields => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const isURL = (v: string): boolean => /^https?:\/\/[^\s/]/i.test(v);

/**
 * Servers from whatever a server's own page says to paste: its address, the
 * command that starts it, a block of another app's settings (JSON or TOML), or
 * the line that adds it to an agent. Never throws: what it can't read it says.
 */
export function parseServers(pasted: string): ParsedServers {
  const input = unwrap(pasted);
  if (!input) return { servers: [], problem: "" };
  let read: Read;
  try {
    read = readAny(input);
  } catch {
    read = problem("That couldn't be read. Paste an address, a start command or a settings block.");
  }
  const taken = new Set<string>();
  const servers = read.found.map(({ name, config, required = [] }) => {
    const free = freeName(name?.trim() || guessName(config), taken);
    taken.add(free);
    return { name: free, config, required };
  });
  return { servers, problem: read.problem ?? "" };
}

/** Without the code fence, and the prompt a command was copied with. */
function unwrap(pasted: string): string {
  const plain = pasted.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").replace(/[\u00A0\u200B]/g, " ").trim();
  const fenced = /^```[^\n]*\n([\s\S]*?)\n?```$/.exec(plain)?.[1] ?? plain;
  return fenced.replace(/^[$>] +/gm, "").trim();
}

function readAny(input: string): Read {
  if (input.startsWith("{")) return readJSON(input);
  // Copied out of the middle of a file, without the braces around it.
  if (/^"[^"\n]*"\s*:/.test(input)) return readJSON(`{${input.replace(/,\s*$/, "")}}`);
  if (/^\s*(\[+\s*)?["']?mcp_servers\b/m.test(input)) return readCodexTOML(input);
  if (input.startsWith("[")) return problem("That list couldn't be read. Paste the whole block, from its first { to its last }.");
  return readLines(input.replace(/\\\n\s*/g, " ").split("\n"));
}

// JSON

/** JSON as people keep it: with comments, and a comma after the last one. */
function looseJSON(input: string): unknown {
  try {
    return JSON.parse(input);
  } catch {
    const bare = input.replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_, string?: string) => string ?? "");
    return JSON.parse(bare.replace(/("(?:\\.|[^"\\])*")|,(?=\s*[}\]])/g, (_, string?: string) => string ?? ""));
  }
}

function readJSON(input: string): Read {
  let root: unknown;
  try {
    root = looseJSON(input);
  } catch {
    return problem("This JSON is incomplete. Paste the whole block, from its first { to its last }.");
  }
  return isFields(root) ? readBlock(root) : problem("There is no server in this JSON.");
}

/** Where the apps that have such a block keep their servers in it. */
function serversIn(root: Fields): Fields | null {
  for (const key of ["mcpServers", "servers", "mcp_servers", "context_servers"]) {
    if (isFields(root[key])) return root[key];
  }
  if (isFields(root.mcp)) return serversIn(root.mcp) ?? root.mcp;
  return null;
}

const looksLikeServer = (v: Fields): boolean => ["command", "url", "serverUrl", "httpUrl"].some((key) => key in v && !isFields(v[key]));

function readBlock(root: Fields): Read {
  const inside = serversIn(root);
  if (!inside && looksLikeServer(root)) return readMap([[text(root.name), root]]);
  const entries = Object.entries(inside ?? root).filter((e): e is [string, Fields] => isFields(e[1]));
  if (inside && entries.length === 0) return problem("There are no servers in this block.");
  if (!inside && !entries.some(([, v]) => looksLikeServer(v))) return problem("There is no server in this block. It needs a command or a url.");
  return readMap(entries);
}

function readMap(entries: [string, Fields][]): Read {
  const found: Found[] = [];
  const bad: string[] = [];
  for (const [name, fields] of entries) {
    const server = fromFields(fields);
    if (server) found.push({ ...server, name });
    else bad.push(name || "This server");
  }
  if (bad.length === 0) return { found };
  const names = bad.length > 3 ? `${bad.slice(0, 3).join(", ")} and ${bad.length - 3} more` : bad.join(", ");
  return { found, problem: `${names} ${bad.length > 1 ? "have" : "has"} no command or url.` };
}

/** What stands for a value its reader has to fill in: VS Code asks for these itself. */
const ASKED = /\$\{input:[^}]*\}/;

/** Names and values, as text. A value that has to be asked for comes back empty, and required. */
function pairs(raw: unknown, required: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  if (!isFields(raw)) return out;
  for (const [key, value] of Object.entries(raw)) {
    const asked = value === null || isFields(value) || Array.isArray(value) || ASKED.test(String(value));
    out[key] = asked ? "" : String(value);
    if (asked) required.push(key);
  }
  return out;
}

const addressType = (named: unknown, url: string): McpServerType => {
  const type = text(named).toLowerCase();
  if (type === "sse") return "sse";
  // Without a word on it, the older kind is told by how its address ends.
  return !type && /\/sse\/?(\?|$)/.test(url) ? "sse" : "http";
};

function fromFields(fields: Fields): Found | null {
  const required: string[] = [];
  const url = text(fields.httpUrl) || text(fields.serverUrl) || text(fields.url);
  if (url) {
    const headers = pairs(fields.headers ?? fields.http_headers, required);
    // Named after a variable of the shell's, which the app doesn't read.
    for (const header of isFields(fields.env_http_headers) ? Object.keys(fields.env_http_headers) : []) {
      headers[header] = "";
      required.push(header);
    }
    if (text(fields.bearer_token_env_var)) {
      headers.Authorization = "";
      required.push("Authorization");
    }
    const type = fields.httpUrl ? "http" : addressType(fields.type ?? fields.transport, url);
    return { config: { type, url, headers }, required };
  }
  const list = Array.isArray(fields.command) ? fields.command.map(String) : null;
  let command = list ? (list[0] ?? "") : text(fields.command);
  let args = list ? list.slice(1) : Array.isArray(fields.args) ? fields.args.map(String) : [];
  // All of it in one line. One that starts with a folder may just have a space in it.
  if (!list && args.length === 0 && /\s/.test(command) && !/^[/~.]|^[A-Za-z]:\\/.test(command)) {
    [command, ...args] = splitArgs(command).args;
  }
  if (!command) return null;
  return { config: { type: "stdio", command, args, env: pairs(fields.env ?? fields.environment, required) }, required };
}

// TOML

function readCodexTOML(input: string): Read {
  try {
    const servers = serversIn(readToml(input));
    return servers ? readBlock({ mcpServers: servers }) : problem("There are no servers in this block.");
  } catch (e) {
    return problem(`This block couldn't be read: ${(e as Error).message}.`);
  }
}

// Commands and addresses

const ADDS = /(^|\s)mcp\s+add(-json)?(\s|$)|\s--add-mcp(\s|=)/;

function readLines(raw: string[]): Read {
  const lines = raw.map((line) => line.trim()).filter((line) => line && !line.startsWith("#"));
  if (lines.length === 0) return problem("There is only a comment here. Paste an address or a start command.");
  if (lines.some((line) => ADDS.test(line)) || lines.every((line) => isAddress(line))) {
    const reads = lines.map(readLine);
    return { found: reads.flatMap((r) => r.found), problem: reads.find((r) => r.problem)?.problem };
  }
  if (lines.length > 1) return problem("There are several commands here. Paste the one that starts the server.");
  return readLine(lines[0]);
}

const LOCAL = /^(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i;
const isAddress = (line: string): boolean =>
  isURL(line) ? !/\s/.test(line) : LOCAL.test(line) || /^[\w-]+(\.[\w-]+)+(:\d+)?\/\S*$/.test(line);

function readLine(line: string): Read {
  if (isAddress(line)) {
    const url = isURL(line) ? line : `${LOCAL.test(line) ? "http" : "https"}://${line}`;
    return { found: [{ config: { type: addressType("", url), url, headers: {} } }] };
  }
  if (/^[a-z]+:\/\//i.test(line) && !isURL(line)) return problem("An address starts with https:// or http://.");
  if (isURL(line)) return problem("An address has no spaces in it. Paste only the address, and add its headers after.");
  const { args: words, open } = splitArgs(line);
  if (open) return problem("A quote is never closed. Paste the whole command.");
  if (ADDS.test(line)) return readAdd(words);
  return readCommand(words);
}

const VARIABLE = /^[A-Za-z_][A-Za-z0-9_]*=/;
const INSTALLS: [RegExp, string][] = [
  [/^(sudo )?(npm|pnpm|yarn|bun) (i|install|add)\b/, "installs"],
  [/^(sudo )?(pip3?|pipx|brew|cargo|apt|apt-get|go|uv tool) install\b/, "installs"],
  [/^(git clone|docker pull)\b/, "downloads"],
];

/** `NAME=value program and its arguments`. */
function readCommand(words: string[]): Read {
  const rest = words[0] === "env" ? words.slice(1) : [...words];
  const env: Record<string, string> = {};
  while (rest.length > 0 && VARIABLE.test(rest[0])) setPair(env, rest.shift()!, "=");
  if (rest.length === 0) return problem("There is no command after the variables.");
  const does = INSTALLS.find(([start]) => start.test(rest.join(" ")))?.[1];
  if (does) return problem(`That only ${does} it. Paste the command that starts the server.`);
  return { found: [{ config: { type: "stdio", command: rest[0], args: rest.slice(1), env } }] };
}

function setPair(into: Record<string, string>, pair: string, between: "=" | ":"): boolean {
  const at = pair.indexOf(between);
  if (at <= 0) return false;
  into[pair.slice(0, at).trim()] = between === ":" ? pair.slice(at + 1).trim() : pair.slice(at + 1);
  return true;
}

/** The flags of any agent's `mcp add` that say nothing of the server, and take a value. */
const PASSED_OVER = new Set(["-s", "--scope", "--client-id", "--callback-port", "--timeout", "--description", "--include-tools", "--exclude-tools"]);
const FLAGS: Record<string, "env" | "header" | "transport" | "url" | "token"> = {
  "-e": "env", "--env": "env",
  "-H": "header", "--header": "header", "--headers": "header",
  "-t": "transport", "--transport": "transport", "--type": "transport",
  "--url": "url",
  "--bearer-token-env-var": "token",
};

/** The line that adds a server to an agent, whichever agent's it is. */
function readAdd(words: string[]): Read {
  const direct = words.findIndex((w) => w === "--add-mcp" || w.startsWith("--add-mcp="));
  if (direct >= 0) return readJSON(words[direct].slice("--add-mcp=".length) || (words[direct + 1] ?? ""));
  const start = words.findIndex((w, i) => w === "mcp" && /^add(-json)?$/.test(words[i + 1] ?? ""));
  if (start < 0) return readCommand(words);
  const json = words[start + 1] === "add-json";

  const env: Record<string, string> = {};
  const headers: Record<string, string> = {};
  const required: string[] = [];
  let transport = "";
  let url = "";
  const plain: string[] = [];
  const rest = words.slice(start + 2);
  while (rest.length > 0) {
    const word = rest.shift()!;
    if (word === "--") {
      plain.push(...rest.splice(0));
    } else if (word.startsWith("-") && word.length > 1) {
      const eq = word.startsWith("--") ? word.indexOf("=") : -1;
      const flag = eq > 0 ? word.slice(0, eq) : word;
      const kind = FLAGS[flag];
      if (!kind && !PASSED_OVER.has(flag)) continue;
      const value = eq > 0 ? word.slice(eq + 1) : rest.shift();
      if (value === undefined || value === "--") return problem(`${flag} has nothing after it.`);
      if (kind === "env") {
        if (!setPair(env, value, "=")) return problem(`${flag} needs a name and a value, like ${flag} API_KEY=value.`);
        // One flag may be followed by several.
        while (rest.length > 0 && VARIABLE.test(rest[0])) setPair(env, rest.shift()!, "=");
      } else if (kind === "header") {
        if (!setPair(headers, value, ":")) return problem(`${flag} needs a name and a value, like ${flag} "Authorization: Bearer key".`);
        while (rest.length > 0 && /^[\w-]+:(?!\/\/)/.test(rest[0])) setPair(headers, rest.shift()!, ":");
      } else if (kind === "transport") transport = value.toLowerCase();
      else if (kind === "url") url = value;
      else if (kind === "token") {
        headers.Authorization = "";
        required.push("Authorization");
      }
    } else {
      plain.push(word);
      // From the program on, the words are its own. An address may have flags after it.
      if (!json && !url && plain.length === 2 && !isURL(word)) plain.push(...rest.splice(0).filter((w, i) => i > 0 || w !== "--"));
    }
  }

  const [name, ...target] = plain;
  if (!name) return problem("This command doesn't name a server.");
  if (json) {
    const block = readJSON(target.join(" "));
    return { ...block, found: block.found.map((it) => ({ ...it, name })) };
  }
  // No name, only where it is: it gets one from that.
  const nameless = target.length === 0 && !url && isURL(name);
  url ||= nameless ? name : isURL(target[0] ?? "") ? target[0] : "";
  if (url) {
    if (!isURL(url)) return problem("An address starts with https:// or http://.");
    return { found: [{ name: nameless ? "" : name, config: { type: addressType(transport, url), url, headers }, required }] };
  }
  if (target.length === 0) return problem(`There is no command or address for “${name}”.`);
  if (transport === "http" || transport === "sse") return problem(`“${target[0]}” isn't an address. It starts with https:// or http://.`);
  return { found: [{ name, config: { type: "stdio", command: target[0], args: target.slice(1), env } }] };
}
