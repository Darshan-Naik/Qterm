import { formatArgs } from "../mcp/serverText.ts";
import type { ServerConfig } from "../mcp/types.ts";
import type { FoundServer, ServerAgent, SharedServer, SharedServerStatus } from "./sharedServers.ts";

/** What is said of a server, in the few words there is room for. */

export type StatusTone = "ok" | "warn" | "bad" | "busy" | "off";

const STATUS: Record<SharedServerStatus, { label: string; tone: StatusTone }> = {
  unknown: { label: "Not checked yet", tone: "off" },
  checking: { label: "Checking…", tone: "busy" },
  connected: { label: "Connected", tone: "ok" },
  "needs-auth": { label: "Needs sign-in", tone: "warn" },
  failed: { label: "Failed", tone: "bad" },
};

/** One that needs a key and not a browser says so: there is nowhere to sign in. */
export function serverStatus(s: Pick<SharedServer, "status" | "type">): { label: string; tone: StatusTone } {
  if (s.status === "needs-auth" && s.type === "stdio") return { label: "Needs a key", tone: "warn" };
  return STATUS[s.status] ?? STATUS.unknown;
}

/** Signed in to in a browser, or asking for it. */
export const usesSignIn = (s: Pick<SharedServer, "oauth" | "status" | "type">): boolean =>
  s.type !== "stdio" && (s.oauth || s.status === "needs-auth");

/**
 * How a sign-in under way ended, or "" while it is waited for. One that failed
 * says why; a server merely asked again meanwhile has nothing to say.
 */
export function signInEnd(
  before: Pick<SharedServer, "signedIn" | "checkedAt">,
  now: Pick<SharedServer, "status" | "detail" | "signedIn" | "checkedAt">
): "done" | "failed" | "" {
  const moved = now.checkedAt > before.checkedAt;
  if (moved && now.status === "needs-auth" && now.detail) return "failed";
  return now.signedIn && (moved || !before.signedIn) ? "done" : "";
}

/** What it runs or connects to, in a line. */
export const serverTarget = (c: Pick<ServerConfig, "type" | "command" | "args" | "url">): string =>
  c.type === "stdio" ? [c.command, formatArgs(c.args)].filter(Boolean).join(" ") : (c.url ?? "");

/** Which agents have it, as a count; "" until they are known. */
export function agentsLine(offFor: readonly string[], agents: readonly Pick<ServerAgent, "adapterId">[]): string {
  if (agents.length === 0) return "";
  const on = agents.filter((a) => !offFor.includes(a.adapterId)).length;
  if (on === agents.length) return "All agents";
  return on === 0 ? "No agents" : `${on} of ${agents.length} agents`;
}

export const toolsLine = (count: number): string => (count === 1 ? "1 tool" : `${count} tools`);

const folderName = (path: string): string => path.replace(/\/+$/, "").split("/").pop() || path;

/** Who has a server of the agents' own, and where. */
export const foundLine = (s: Pick<FoundServer, "agents" | "project">): string =>
  [s.agents.map((a) => a.name).join(", "), s.project ? `Only in ${folderName(s.project)}` : ""].filter(Boolean).join(" · ");

/** The same name may be there twice, as two servers. */
export const foundKey = (s: FoundServer): string => JSON.stringify([s.name, s.target, s.project, s.agents.map((a) => a.adapterId)]);

/** What of it is sent when it is saved: what its kind has no use for goes. */
export function configToSave(c: ServerConfig): ServerConfig {
  if (c.type === "stdio") return { type: c.type, command: (c.command ?? "").trim(), args: c.args ?? [], env: c.env ?? {} };
  const clientId = (c.clientId ?? "").trim();
  const clientSecret = (c.clientSecret ?? "").trim();
  return {
    type: c.type,
    url: (c.url ?? "").trim(),
    headers: c.headers ?? {},
    ...(clientId ? { clientId } : {}),
    ...(clientSecret ? { clientSecret } : {}),
  };
}

/** What keeps it from being saved, or "". */
export function whatIsMissing(name: string, c: ServerConfig, taken: readonly string[]): string {
  if (!name.trim()) return "Give it a name.";
  if (taken.includes(name.trim())) return `You already have a server named “${name.trim()}”.`;
  if (c.type === "stdio") return c.command?.trim() ? "" : "Add the command that starts it.";
  if (!c.url?.trim()) return "Add its address.";
  return /^https?:\/\/[^\s/]+\S*$/i.test(c.url.trim()) ? "" : "An address starts with https:// or http://.";
}
