import type { McpServerType, ServerConfig } from "@/features/mcp/types";
import { callOn } from "@/lib/onMachine";

/**
 * The MCP servers every agent shares, and the calls about them. Each takes the
 * computer it is about first: "" for this one.
 */

export type SharedServerStatus = "unknown" | "checking" | "connected" | "needs-auth" | "failed";

export type SharedServer = {
  id: string;
  name: string;
  type: McpServerType;
  command: string;
  args: string[];
  url: string;
  /** Which there are. Their values stay with the app and come empty. */
  env: Record<string, string>;
  headers: Record<string, string>;
  /** The user's own OAuth client, if it has one. */
  clientId?: string;
  /** Agents it is switched off for, by adapter. */
  offFor: string[];
  /** It is signed in to in a browser. */
  oauth: boolean;
  signedIn: boolean;
  status: SharedServerStatus;
  /** What went wrong, in the server's words. */
  detail: string;
  /** When it was last asked, in ms; 0 for never. */
  checkedAt: number;
  tools: { name: string; description: string }[];
};

/** An agent that can be given servers. */
export type ServerAgent = {
  adapterId: string;
  name: string;
  /** Its terminal sessions get them too, not only its chats. */
  terminal: boolean;
};

/** A server in the agents' own settings. */
export type FoundServer = {
  name: string;
  type: McpServerType;
  /** Its command or address. */
  target: string;
  agents: { adapterId: string; name: string }[];
  /** The one project it is for; "" for all. */
  project: string;
  canMove: boolean;
  /** It is one of the shared ones already. */
  shared: boolean;
};

type Wire<T> = { [K in keyof T]: T[K] extends readonly unknown[] | Record<string, string> ? T[K] | null : T[K] };

/** Go sends an empty list as null. */
const fromWire = (s: Wire<SharedServer>): SharedServer => ({
  ...s,
  args: s.args ?? [],
  env: s.env ?? {},
  headers: s.headers ?? {},
  offFor: s.offFor ?? [],
  tools: s.tools ?? [],
});

export const listSharedServers = async (machineId: string): Promise<SharedServer[]> =>
  ((await callOn<Wire<SharedServer>[] | null>(machineId, "SharedMCPServers")) ?? []).map(fromWire);

export const listServerAgents = async (machineId: string): Promise<ServerAgent[]> =>
  (await callOn<ServerAgent[] | null>(machineId, "SharedMCPAgents")) ?? [];

export const listFoundServers = async (machineId: string): Promise<FoundServer[]> =>
  ((await callOn<Wire<FoundServer>[] | null>(machineId, "AgentMCPServers")) ?? []).map((s) => ({ ...s, agents: s.agents ?? [] }));

/**
 * Adds one (`id` "") or changes it. An empty value of a variable or header keeps
 * the one saved; one that is left out goes.
 */
export const saveSharedServer = async (machineId: string, id: string, name: string, config: ServerConfig): Promise<SharedServer> =>
  fromWire(await callOn<Wire<SharedServer>>(machineId, "SaveSharedMCPServer", id, name, config));

export const removeSharedServer = (machineId: string, id: string) => callOn<void>(machineId, "RemoveSharedMCPServer", id);

export const setServerAgent = (machineId: string, id: string, adapterId: string, on: boolean) =>
  callOn<void>(machineId, "SetSharedMCPAgent", id, adapterId, on);

export const checkSharedServer = async (machineId: string, id: string): Promise<SharedServer> =>
  fromWire(await callOn<Wire<SharedServer>>(machineId, "CheckSharedMCPServer", id));

/** Starts a sign-in and answers with the page to open for it. */
export const startServerSignIn = (machineId: string, id: string) => callOn<{ url: string }>(machineId, "SignInSharedMCPServer", id);

/** Ends a sign-in with the address its page went to, for one that couldn't come back by itself. */
export const finishServerSignIn = (machineId: string, id: string, address: string) =>
  callOn<void>(machineId, "FinishSharedMCPSignIn", id, address);

export const signOutOfServer = (machineId: string, id: string) => callOn<void>(machineId, "SignOutSharedMCPServer", id);

export const moveToShared = async (machineId: string, name: string, adapterIds: string[], keep: boolean): Promise<SharedServer> =>
  fromWire(await callOn<Wire<SharedServer>>(machineId, "MoveMCPServerToShared", name, adapterIds, keep));
