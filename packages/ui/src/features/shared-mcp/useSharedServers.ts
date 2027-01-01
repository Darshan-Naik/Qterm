import { useEffect } from "react";
import { invalidateQuery, setQueryData } from "qortex-query-react";
import { useQueryWhen } from "@/queries/useQueryWhen";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import {
  listFoundServers,
  listServerAgents,
  listSharedServers,
  type FoundServer,
  type ServerAgent,
  type SharedServer,
} from "./sharedServers";

const KEY = "shared-mcp";
const keyOf = (machineId: string, what: "servers" | "agents" | "found") => [KEY, machineId, what];

/** Computers whose servers were asked for. */
const asked = new Set<string>();

export function invalidateSharedServers(machineId: string) {
  if (!asked.has(machineId)) return;
  for (const what of ["servers", "agents", "found"] as const) invalidateQuery(keyOf(machineId, what));
}

let subscribed = false;

function ensureSubscribed() {
  if (subscribed) return;
  subscribed = true;
  // Said at every step of every check, and the agents' own settings are files to
  // read: those only change with what the user does here, which reads them again.
  EventsOn("shared-mcp:changed", () => {
    if (asked.has("")) invalidateQuery(keyOf("", "servers"));
  });
  EventsOn("providers:changed", () => invalidateSharedServers(""));
  EventsOn("machine:agents", (machineId: string) => invalidateSharedServers(machineId));
}

/** Shows a change to a server before the app has answered, or what it answered. */
export function patchSharedServer(machineId: string, id: string, change: (server: SharedServer) => SharedServer) {
  setQueryData(keyOf(machineId, "servers"), (list: SharedServer[] | undefined) =>
    (list ?? []).map((s) => (s.id === id ? change(s) : s))
  );
}

/** Lists one that was just added, or has just answered. */
export function addSharedServer(machineId: string, server: SharedServer) {
  setQueryData(keyOf(machineId, "servers"), (list: SharedServer[] | undefined) => [
    ...(list ?? []).filter((s) => s.id !== server.id),
    server,
  ]);
}

const OPTIONS = {
  staleTime: 10_000,
  // The names of keys are nobody's business on disk.
  persist: false,
  refetchOnSubscribe: "always",
  usePreviousDataOnError: true,
} as const;

export type SharedServers = {
  /** Undefined until known, and for good on a machine whose Qterm is too old to have any. */
  servers: SharedServer[] | undefined;
  agents: ServerAgent[];
  found: FoundServer[];
  failed: boolean;
};

const NO_AGENTS: ServerAgent[] = [];
const NO_FOUND: FoundServer[] = [];

/** The servers a computer's agents share, who can have them, and what the agents have of their own. */
export function useSharedServers(machineId = "", enabled = true): SharedServers {
  useEffect(() => {
    if (!enabled) return;
    ensureSubscribed();
    asked.add(machineId);
  }, [machineId, enabled]);
  const servers = useQueryWhen(keyOf(machineId, "servers"), { ...OPTIONS, enabled, fetcher: () => listSharedServers(machineId) });
  const agents = useQueryWhen(keyOf(machineId, "agents"), { ...OPTIONS, enabled, fetcher: () => listServerAgents(machineId) });
  const found = useQueryWhen(keyOf(machineId, "found"), { ...OPTIONS, enabled, fetcher: () => listFoundServers(machineId) });
  return {
    servers: servers.data as SharedServer[] | undefined,
    agents: (agents.data as ServerAgent[] | undefined) ?? NO_AGENTS,
    found: (found.data as FoundServer[] | undefined) ?? NO_FOUND,
    failed: !!servers.isError,
  };
}
