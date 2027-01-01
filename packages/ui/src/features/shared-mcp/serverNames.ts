import type { ServerConfig } from "../mcp/types.ts";

/** What a server is called when nothing says so: after its package, or its site. */

/** Programs that run another, and the words of theirs that come before its name. */
const RUNNERS = new Set([
  "npx", "bunx", "pnpx", "uvx", "pipx", "npm", "pnpm", "yarn", "bun", "uv", "deno", "node", "tsx",
  "python", "python3", "docker", "podman", "env", "cmd", "sh", "bash", "zsh",
]);
const SUBCOMMANDS = new Set(["run", "exec", "dlx", "tool", "x", "start", "container", "/c", "--"]);
/** Flags followed by a value, which isn't what is run. */
const TAKES_VALUE = new Set([
  "-e", "--env", "--env-file", "-v", "--volume", "--mount", "-p", "--publish", "--name", "--network",
  "--from", "--with", "--directory", "--project", "--python", "-w", "--workdir", "-u", "--user",
  "--platform", "--entrypoint", "--add-host", "-c", "--prefix", "-r", "--require", "--import", "--loader",
]);

const slug = (text: string): string =>
  text
    .replace(/[^A-Za-z0-9_-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "");

/** "@scope/thing-mcp-server@latest" without all that is said of every one of them. */
function packageName(spec: string): string {
  const path = spec.replace(/\\/g, "/").replace(/\/+$/, "");
  const scope = /^@([^/]+)\//.exec(path)?.[1] ?? "";
  const last = (path.split("/").pop() ?? "")
    .replace(/(?<=.)[@:#=].*$/, "")
    .replace(/\[.*$/, "")
    .replace(/\.(git|[cm]?[jt]s|py|exe|sh|jar)$/i, "");
  const core = last
    .replace(/^(mcp[-_]server|server[-_]mcp|mcp|server)[-_]/i, "")
    .replace(/[-_](mcp[-_]server|server[-_]mcp|mcp|server)$/i, "");
  if (!/^(mcp|server|mcp[-_]server|index|main|cli|src)$/i.test(core)) return slug(core);
  // A file named like every other: the folder it is in says more.
  const folders = path.split("/").slice(0, -1).filter((f) => !/^(@.*|\.{0,2}|dist|build|src|out|bin|lib)$/i.test(f));
  return slug(scope || folders.pop() || core);
}

function siteName(url: string): string {
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return "";
  }
  if (host === "localhost" || /^[\d.]+$/.test(host) || host.startsWith("[")) return "local";
  const labels = host.split(".");
  const own = labels.length > 1 ? labels.slice(0, -1) : labels;
  return slug(own.find((label) => !/^(mcp|api|www|app|server)$/i.test(label)) ?? own[0]);
}

export function guessName(config: ServerConfig): string {
  if (config.type !== "stdio") return siteName(config.url ?? "") || "server";
  const command = config.command ?? "";
  const program = command.replace(/\\/g, "/").split("/").pop() ?? "";
  const args = config.args ?? [];
  if (RUNNERS.has(program.replace(/\.(exe|cmd)$/i, ""))) {
    for (let i = 0; i < args.length; i++) {
      const arg = args[i];
      // "python -m thing": what follows is the thing itself.
      if (TAKES_VALUE.has(arg)) i++;
      else if (arg.startsWith("-") || SUBCOMMANDS.has(arg) || RUNNERS.has(arg)) continue;
      // A bridge to a site: the site is the server.
      else if (/^mcp-remote(@|$)/.test(arg)) return siteName(args.find((a) => /^https?:/.test(a)) ?? "") || "mcp-remote";
      else return packageName(arg) || "server";
    }
  }
  return packageName(command) || "server";
}

/** The name, or with a number after it when it is taken. */
export function freeName(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(name)) return name;
  let n = 2;
  while (taken.has(`${name}-${n}`)) n++;
  return `${name}-${n}`;
}
